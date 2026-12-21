# Architecture Détour

Radar culturel local (Orléans et environs). Doc alignée sur le **code actuel** du dépôt, avec des **conventions normatives** pour guider les évolutions (§13).

Détour est un **monolithe modulaire pragmatique** : pas de microservices, pas de Clean Architecture cérémoniale, pas de DDD inutile.

## 1. Vue d’ensemble

En production ciblée (`DETOUR_EVENT_SOURCE=database`), les sources externes ne sont touchées que par le sync ; la home lit PostgreSQL puis applique le métier Détour / IA.

```
Sources externes (Opendatasoft Orléans / données OpenAgenda, iCal Saran, …)
        │
        ▼
  Sync planifié / manuel
  (cron Vercel ou POST interne)
        │
        ▼
    PostgreSQL
    (events, source_syncs)
        │
        ▼
  createHomeEventSource()  →  DatabaseEventSourceAdapter
        │
        ▼
     EventService
   (fraîcheur → classif → dédup → ranking → shortlist → IA → éditorial)
        │
        ▼
  mapDetourEventToEventItem  →  HomePage (EventItem)
```

Mode `live` (comportement par défaut lorsque `DETOUR_EVENT_SOURCE` est absent) : la home lit encore Orléans+Saran via composite + cache d’ingestion — voir §11. La production ciblée doit rester explicitement en `database`.

## 2. Les deux flux principaux

### A. Synchronisation

```
GET  /api/cron/event-sync      (CRON_SECRET, vercel.json → 0 5 * * * UTC)
POST /api/internal/event-sync  (EVENT_SYNC_SECRET)
        │
        ▼
runDetourEventSync()
        │
        ▼
createDetourSyncSources()     → OrleansEventAdapter, SaranEventAdapter, IngreAgendaEventAdapter
        │
        ▼
syncEventSources()            → une source après l’autre, erreurs isolées
        │
        ▼
syncEventSource(adapterId)
  1. ensureSourceRow
  2. tryAcquireLease (token UUID, TTL 20 min)
  3. fetchUpcomingEvents hors transaction  (HTTP source)
  4. garde empty_corpus si corpus déjà actif et fetch vide
  5. BEGIN → lockAndVerifyLease → upsertMany → deactivateNotSeenSince
     → markSuccess → COMMIT
```

Points clés :

- **Lease** : `source_syncs.sync_lock_token` + `sync_locked_until` ; vérifié à nouveau avant écriture (`lockAndVerifyLease`). Skip si busy / lost lease.
- **Isolation** : une source en erreur ne stoppe pas les suivantes (`syncEventSources` catch + `SyncResult`).
- **Upsert** : événements normalisés `DetourEvent` → table `events` (`adapter_id`, `last_seen_at` = marqueur de sync).
- **Désactivation** : `deactivateNotSeenSince` — actifs non revus dans ce sync → `is_active = false`.
- **Fenêtre** : 180 jours (`runDetourEventSync` et `app/_server/load-home-page.ts`).

#### Intégrité des snapshots source

La désactivation des événements absents suppose que le fetch d’un adapter représente un snapshot complet de la fenêtre demandée.

Un adapter ne doit donc jamais retourner silencieusement un corpus partiel. En cas d’échec HTTP, pagination incomplète, échec de fiche détail ou réponse incohérente, le sync doit échouer (`fetch_failed`) **avant** l’écriture / désactivation.

Trois situations à distinguer :

| Cas | Exemple | Comportement |
|-----|---------|--------------|
| **A** — baisse légitime | Moins d’événements réellement publiés | Sync OK ; `deactivateNotSeenSince` retire les absents |
| **B** — incident détectable | HTTP/pagination/détail en échec | Throw adapter → `fetch_failed` ; **aucune** écriture / désactivation |
| **C** — baisse forte sans preuve d’incident | Feed OK mais volume suspect | Sync OK (pas de seuil arbitraire) ; `previousActiveCount` vs `fetchedCount` sur `SyncResult` pour investigation |

Adapters sync actifs (fail-closed sur B) : Orléans (`total_count`), Saran (tout mois HTTP non-OK), Ingré / Bouillon / Saint-Jean-le-Blanc (pager + fiches détail).

**Limite du contrat `EventSource`** : le moteur ne voit qu’un `DetourEvent[]` réussi. Un corpus partiel **non détecté** par l’adapter (ex. mois iCal 200 OK mais vide à tort ; records ODS mappés à `null`) est traité comme A — pas de blocage automatique. Correction = renforcer l’adapter, pas un seuil % global.

#### Cas `empty_corpus`

Si un sync a déjà des événements actifs (`previousActiveCount > 0`) et qu’un fetch retourne `[]`, le moteur refuse l’écriture avec `errorCode: empty_corpus` et **conserve** l’ancien corpus actif (anti-wipe). Des fantômes peuvent rester jusqu’à un fetch non vide.

Fichiers : `src/application/event-sync/*`, `src/infrastructure/create-detour-sync-sources.ts`, `src/infrastructure/db/*`, `src/app/api/cron|internal/event-sync/`.

### B. Lecture Home et Explorer

Caches publics complémentaires — aucun user / session / favori dans ces couches.

```
GET /
  → ISR / Full Route Cache (revalidate 6h)     # HTML public CDN
  → loadHomePage()                             # pas de headers()/session
       → getCachedPublicHomeData()             # Data Cache tag public-home:orleans (6h)
            → unstable_cache(getPublicHomeSnapshot)   # SQL + pipeline Radar (clé source-dates-v4)
            → materializePublicHomeData(snapshot)     # IA hors nest (cache IA 7j)
  → <HomePage /> : hero, Radar (+ lien /explorer), compte guest, debug
  → client : useSession
       → usePersonalData + useEventPersonalActions(returnPath: "/")
            → listMyFavoriteEventIds / listMyCarnetsState
```

```
GET /explorer
  → ISR / Full Route Cache (revalidate 6h)
  → loadExplorerPage()                         # pas de session / favoris / Radar / IA
       → getCachedPublicExplorerInitialPage()  # tag public-explorer:orleans (6h)
            → getPublicExplorerInitialPage()   # listExplorerEvents(weekend, 12)
            # module indépendant de next-public-home-cache / get-public-home-data
  → <ExplorerPage /> : filtres, cartes, pagination (h1 « Explorer les sorties »)
  → client : useSession
       → usePersonalData + useEventPersonalActions(returnPath: "/explorer")
  → append filtres : server action loadExplorerEvents (totalCount: null ; client garde le total initial)
```

Slug territoire commun aux tags / clés : `src/config/public-territory.ts`
(`PUBLIC_TERRITORY_SLUG`) — config pure, sans I/O ni wiring Radar / IA.
Les deux caches l’importent directement ; Explorer ne charge pas le module Home.

Données personnelles partagées (client) :

- `usePersonalData` (`src/components/personal/`) porte les IDs favoris et l’état des carnets : chargements, fusion des réponses tardives, ops locales (ajout / rollback / retrait favori, upsert groupes & **appartenances scopées par événement**), compteurs, génération de session liée aux callbacks (démontage / A→B→A / logout), autorité des IDs face au contenu favoris / debug.
- Les données exposées (favoris, carnets, appartenances, compteurs) appartiennent au compte courant **dès le rendu** : un changement A→B n’affiche pas un frame des favoris de A.
- `replaceMemberships(eventIds, memberships)` ne touche que les événements listés : une ligne absente hors scope n’est pas une suppression ; un retrait dans le scope résiste au snapshot initial tardif.
- Échec du chargement favoris IDs / carnets (`ok: false` / rejet) : conserve l’état local valide, expose une erreur utilisateur + retry (jamais un faux vide confirmé).
- **Home** et **Explorer** consomment chacun une instance de `usePersonalData` (`loadCarnets: true`) + `useEventPersonalActions` (favoris, détail, carnets, auth différée). Pas de provider global ni de copie de l’orchestration complète de `HomePage`.
- **Frise** : `useFrisePersonalData` délègue IDs + état carnets à `usePersonalData` (`loadCarnets` seulement en vue Carnets) et garde l’orchestration propre — contenu favoris, contenu du carnet sélectionné, loading/erreurs associés, callbacks de sélection. Navigation / URL / affichage restent dans `FrisePageClient`.
- Une réponse initiale **tardive** est **fusionnée** avec les modifications locales ciblées (ex. ajout favori `C` pendant le load de `[A,B]` → `[A,B,C]` ; création de carnet G2 pendant le load de G1 → G1∪G2). Le contenu favoris récemment chargé (ou `__friseSetFavoriteIds`) prime sur une ancienne réponse d’IDs.
- Pas d’import croisé d’internals entre features ; pas de provider / cache global pour ce partage.

Surfaces dialog empilables (F2 itération 1) :

- `useStackedDialogLifecycle` + helpers `stacked-dialog` : scroll body en refcount, Échap uniquement sur la couche au sommet, focus à l’ouverture et restauration au déclencheur (sélecteurs de repli selon la surface).
- Consommateurs : `AppModal`, `EventDetailModal`, `FriseDayPanel` — présentations inchangées. Pas de provider. Hors scope it.1 : confinement Tab et neutralisation générale du fond.

Post-sync (cron / internal) :

```
invalidatePublicHomeCache()
  → revalidateTag("public-home:orleans", "max")
invalidatePublicExplorerCache()
  → revalidateTag("public-explorer:orleans", "max")
# pas de revalidatePath — expire soft tags → premier GET bloquant
```

Le cache IA per-event **n’est pas** invalidé au sync : clés content-addressed
(input IA + model + promptVersion). Event inchangé → hit ; event modifié → nouvelle clé.

**Historique éditorial du Radar**

Le cron indépendant `GET /api/cron/radar-history` est planifié à 12 h UTC en production
(`CRON_SECRET`, `VERCEL_ENV=production`). Il lit la Home publique canonique sans transmettre
le secret. L’attribut SSR `data-radar-ids` de `DetourSection` contient les identifiants
ordonnés (tête puis carrousel). Le relevé reflète la réponse servie, y compris si l’ISR
régénère la page en arrière-plan. Le cron ne lance aucun calcul de classement lui-même.

Appliquer `20261221170000_create_radar_daily_selections.sql` avec dbmate avant le déploiement.
Le premier relevé valide de chaque jour civil de Paris est conservé dans
`radar_daily_selections`. La réponse indique `recorded` ou `already_recorded`.
Une Home indisponible, sans Radar ou avec des identifiants invalides renvoie 503.
Une erreur d’écriture renvoie 500. On peut rappeler le même GET avec
`Authorization: Bearer $CRON_SECRET` le jour même. Un jour manquant reste inconnu.

Pour contrôler le dernier relevé sur la base cible, exécuter la requête suivante.

```sql
SELECT selection_day, captured_at, position, event_id, first_seen_day
FROM radar_exposures
WHERE selection_day = (SELECT max(selection_day) FROM radar_daily_selections)
ORDER BY position;
```

La première apparition observée commence avec la collecte. Une nouvelle séance du même
`event_id` conserve son historique. Un changement d’identifiant source crée une nouvelle
identité. Le relevé ne mesure ni les variations intrajournalières ni les vues individuelles.

**Mesurer le renouvellement du Radar**

Depuis la racine du projet, avec Node 22 et `DATABASE_URL` dans l’environnement ou
`.env.local`, lancer l’audit en lecture seule. La commande interroge PostgreSQL une
seule fois, sans accès à la Home, au classement ni au fournisseur IA.

```bash
bun run audit:radar
bun run audit:radar --as-of 2026-12-28 --json
```

Le jour J est le dernier relevé disponible au plus tard à la date demandée
(par défaut aujourd’hui à Paris). Le rapport indique la date réellement retenue.
Pour chaque durée N de 7, 14 ou 30 jours, deux lectures se complètent.

- **Visite à N jours d’intervalle.** On compare J au jour exact J−N. Le taux de
  renouvellement mesure la part des événements de J absents à J−N. Les entrants
  sont distingués selon leur première apparition observée, avant ou après la
  référence. Le Top 3 commun compte les identifiants conservés, indépendamment de
  leur ordre. Le maintien en tête est indiqué séparément. Si J−N manque, la
  comparaison reste indisponible.
- **Exposition sur N jours.** De J−N+1 à J inclus, on compte les événements
  distincts et les jours de présence de chacun dans la sélection, dans le Top 3
  et en tête. Un retour est compté le jour où un événement déjà observé revient
  après une absence attestée la veille. Le rapport précise le nombre de jours et
  de paires de jours consécutifs disponibles. Sans paire, le nombre de retours
  reste inconnu.

Par exemple, pour J au 28 décembre, la semaine couvre les 22 à 28 décembre et
la comparaison utilise le 21. Trois entrées sur dix en fin de sélection donnent
30 % de renouvellement avec un Top 3 inchangé. Le JSON détaille tous les événements,
les dates de retour et les jours manquants. Les titres proviennent du catalogue
actuel, les identifiants historiques restent disponibles même après une suppression.

`app/page.tsx` et `app/explorer/page.tsx` restent des points d’entrée minimaux.
L’orchestration métier vit dans `get-public-home-data` (snapshot + materialize)
et `get-public-explorer-initial-page` (1ʳᵉ page Explorer seule).

En mode **`database`** :

```
DatabaseEventSourceAdapter
  → listUpcomingActiveWithAdapter (PG, is_active)
  → EventService pipeline
  → UI
```

La home **ne contacte pas** OpenAgenda / Saran dans ce mode.

Pipeline `EventService` (détail §5) : ingestion → fraîcheur → classification → dédup → ranking → shortlist IA → assessment/cache (selon config) → sélection éditoriale → planning → résultat.

## 3. Responsabilité des dossiers

Tableau descriptif du **code actuel** (pas la convention cible). Pour les règles d’évolution : §13 ; pour les écarts connus : §11.

| Dossier | Rôle (état actuel) |
|---------|------|
| `src/app` | Routes Next (page, actions, API cron/sync). Composition root. Page loaders dans `app/_server/`. |
| `src/app/_server` | Préparation de données **propre à une page** (ex. `load-home-page.ts`) — pas un use case générique. |
| `src/application` | Use cases et orchestration (`EventService`, Explorer, sync). **Aujourd’hui** on y trouve aussi mapping UI et meta/debug — ce n’est **pas** un précédent pour le nouveau code (voir §11 / §13). |
| `src/application/ai` | Construction du corpus shortlist envoyé à l’IA. |
| `src/application/debug` | Audits Saran / couverture V1 — hors règles produit. |
| `src/application/ingestion` | Shape d’ingestion + stats par adapter. |
| `src/application/event-sync` | Moteur de sync PG (lease, upsert, multi-sources). |
| `src/domain/events` | Modèle `DetourEvent`, classif, dédup, fraîcheur. |
| `src/domain/editorial` | Highlights, planning, badges, type assessment IA. |
| `src/domain/time` | Filtres `WhenFilter` (Europe/Paris). |
| `src/domain/geo` | Distance / (aujourd’hui aussi ancre Orléans + fallbacks — dette §11). |
| `src/infrastructure` | Adapters, factories home/sync, caches, DB, AI providers, Mapado. |
| `src/infrastructure/ai` | Provider OpenAI, DTO, parse, cache assessments. |
| `src/infrastructure/db` | Pool `pg`, repositories events / source_syncs / explorer / availability. |
| `src/infrastructure/sources` | Orléans, Saran, Ingré agenda, lecture `database`. |
| `src/components` | Shell UI global uniquement (ex. `layout/Header`). Petit par design. |
| `src/features` | UI organisée par feature produit (`home`, …) — composants, hooks, debug, tests. |
| `src/config` | Flags AI, mode source, catégories, ville. |
| `src/data` | View models UI (`EventItem`, etc.) — **pas** de règles métier (nom historique, voir §11). |
| `src/lib` | Utilitaires UI (`cn`). |

## 4. Modèle central

`DetourEvent` (`src/domain/events/event.ts`) est le modèle normalisé unique :

- **adapters** (Orléans, Saran, …) → `DetourEvent`
- **DB** stocke les champs normalisés (+ `adapter_id`, `is_active`, `last_seen_at`)
- **domaine** (classif, dédup, ranking, …) travaille sur `DetourEvent`
- **UI** reçoit `EventItem` via `mapDetourEventToEventItem` / highlights

`relevance` / `relevanceReason` sont calculés par le métier, pas fournis comme vérité par la source.

## 5. Pipeline métier EventService

`EventService` (`src/application/event.service.ts`) **orchestre** ; il ne contient pas les algorithmes (scores, seuils, matching).

1. **ingestion** — `ingestRaw` (API riche ou `fetch` + `ingestionFromPlainEvents`)
2. **freshness** — `filterStillActiveEvents`
3. **classification** — `classifyEventRelevance`
4. **dedup** — `deduplicateEvents`
5. **deterministic ranking** — `rankDetourHighlightCandidates`
6. **AI shortlist** — `buildAiHighlightShortlist`
7. **assessment / cache** — `assessHighlightsCached` + provider (modes auto/manual/disabled)
8. **editorial selection** — `selectAiDetourHighlights` ou fallback `selectDetourHighlights`
9. **planning** — `selectPlanningEvents`
10. **result** — `UpcomingEventsResult` (+ stats / debug)

Dette connue, non bloquante à ce stade : debug Saran encore composé dans `composeResult` ; options de cache IA (readThrough / invalidate) encore visibles sur le service — voir §11.

## 6. IA

| Couche | Contenu |
|--------|---------|
| `domain/editorial/` | `AiHighlightAssessment`, `selectAiDetourHighlights`, badges, planning |
| `application/ai/` | `buildAiHighlightShortlist` (+ tailles de buckets) |
| `infrastructure/ai/` | provider OpenAI, `highlight-assessment-input`, parser, cache |

`EventService` ne connaît **pas** : system prompt, parsing JSON brut, batch size HTTP, shape DTO provider.

Composition home : `createHighlightAssessmentProvider()` + cache Next
(`next-ai-assessment-cache`, TTL 7j, clés per-event) dans `get-public-home-data`
(materialize hors nest Home) / actions. Sans clé → noop → fallback déterministe.

Avec le read-through Next, les assessments sont lus dans le cache partagé à
chaque matérialisation. Pas de copie mémoire locale supplémentaire : elle
masquerait un renouvellement / une invalidation selon l’instance serveur pendant
7 jours. Le cache mémoire reste utilisé uniquement sans read-through (scripts,
tests). Le cache public Home / ISR 6h et le batching des seuls misses sont conservés.

La Home conserve deux représentations temporelles dans le même événement :
`sourceDates` (dates de la fiche source, issues de `events.start_at/end_at`) et
`startAt/endAt` (séance actuellement affichée). `toAiHighlightEventInput` utilise
les dates source **à la fois** pour le payload fournisseur et pour sa clé de cache.
Un changement de séance ne change donc pas l'évaluation, même après reconstruction
SQL du snapshot. Un changement de contenu éditorial ou de dates source change la clé.
Aucune nouvelle colonne ni migration ; les séances ne sont ni étendues ni inventées.

La matérialisation projette les séances au même `now` explicite, retire les événements
expirés, recalcule les métadonnées déterministes des candidats et réutilise les IDs et
l'ordre de shortlist du snapshot. Le complément Radar et Planning utilisent ce même
instant. Les règles et poids éditoriaux sont inchangés. Pas de commitment éditorial :
un nouveau corpus ou de nouveaux assessments peuvent légitimement changer la sélection.

Diagnostic temporaire serveur, désactivé par défaut : voir
[`radar-diagnostics.md`](radar-diagnostics.md). Les TTL, tags et invalidations Next
restent identiques ; seule la version de clé du snapshot Home passe à v4 pour éviter
la réutilisation d'un ancien snapshot sans dates source.

## 7. Base de données

Migrations : `db/migrations/` (dbmate). Client : `pg` standard (`infrastructure/db/postgres.ts`) — **pas** de SDK Neon dans le métier ; `DATABASE_URL` (souvent pooled Neon en prod). SSL : `sslmode=verify-full` dans l’URL (pas de override dans le Pool ; pas de `uselibpqcompat`).

**Séances explicites** : `event_occurrences` dépend de l’identité stable
`events.id`. L’adapter Orléans fournit le calendrier `timings` complet, remplacé
dans la transaction de sync existante. `events.occurrences_synced_at` distingue
inconnu et calendrier connu vide. Explorer/Home choisissent une séance pertinente
avant comptage, déduplication et pagination. Détail, favoris, carnets, export ICS et
SEO utilisent ces séances ; les dates des snapshots sont réévaluées après cache.
Contrat et déploiement dans
[`event-occurrences-rollout.md`](event-occurrences-rollout.md).

**`events`** : id, adapter_id, champs DetourEvent, `is_active`, `last_seen_at`, timestamps.

**`source_syncs`** : une ligne par adapter — `last_attempt_at`, `last_success_at`, status, `fetched_count`, erreurs safe, `sync_lock_token` / `sync_locked_until`.

## 8. Sécurité / invariants

- `DATABASE_URL` server-only (`import "server-only"` sur le pool) — jamais `NEXT_PUBLIC_`.
- SQL paramétré dans les repositories.
- Home en mode `database` : pas d’HTTP vers les agendas.
- **Aucun** fallback automatique `database` → `live` ; valeur invalide de `DETOUR_EVENT_SOURCE` → throw.
- Sync : fetch HTTP **hors** transaction ; écritures après re-vérification du lease.
- Une source en échec n’empêche pas les autres.
- Produit / IA : pas d’invention de rareté/scarcity « inventée » (contraintes prompt + badges basés sur scores/raisons explicites).

Auth sync : Bearer timing-safe (`CRON_SECRET` / `EVENT_SYNC_SECRET`).

### Better Auth — rate limiting (S2)

Stockage natif Better Auth **1.7.4** : `rateLimit.storage: "database"` (table `"rateLimit"`). Compteurs partagés entre instances ; un redémarrage n’efface pas le budget. Pas de Redis / `customStorage` / limiteur maison. Activation inchangée : **activé en production** (défaut BA), désactivé hors prod sauf override tests.

**Seuils natifs conservés** (pas de politique custom dans ce lot) :

| Routes (chemins Better Auth) | Fenêtre | Max |
|------------------------------|---------|-----|
| Défaut (autres endpoints `/api/auth/*`) | 10 s | 100 |
| `/sign-in*`, `/sign-up*`, `/change-password*`, `/change-email*` | 10 s | 3 |
| `/request-password-reset`, `/forget-password*`, `/send-verification-email`, OTP reset associés | 60 s | 3 |

UI compte → client BA : `signIn.email`, `signUp.email`, `signIn.social({ provider: "google" })`, `requestPasswordReset`, `sendVerificationEmail`, `deleteUser` (handler `/api/auth/[...all]`).

**Suppression de compte (RGPD)** : `user.deleteUser.enabled` + `sendDeleteAccountVerification` (Resend, même `RESEND_*`). **Pas** de route DELETE maison ni de `userId` client. Avec `sendDeleteAccountVerification`, BA 1.7.4 **n’atteint jamais** la suppression immédiate par session fraîche (email toujours exigé, y compris Google). Gate UI + wrapper POST `/delete-user` : mot de passe obligatoire si provider `credential` (`userHasCredentialPassword` via session serveur, multi-providers inclus ; password absent/vide/espaces → 400) — BA vérifie le password fourni avant l’envoi. Jeton `delete-account-*` (value = userId, 24 h, usage unique au callback). Callback GET exige **session active** du même user + jeton ; `callbackURL=/account/deleted` (constante partagée avec `AccountDangerZone`). BA 1.7.4 succès → 3xx Location + Set-Cookie session. Wrapper GET : recopie les Set-Cookie BA + flash httpOnly `detour_account_deleted` (la page `/account/deleted` n’utilise **pas** `?status=success` comme preuve) ; middleware consomme le flash (maxAge=0) après le 1er rendu ; échec → `/account/deleted?status=invalid`. Cascades SQL : `account` / `session` / `favorites` / `groups` → `user` ; `group_events` → `groups` ; **jamais** les `events` publics. `beforeDelete` : `DELETE FROM verification WHERE value = userId` (reset + delete-account uniquement). Sonde ALS + 503 sur POST `/delete-user` si Resend échoue (pas de faux succès). Residual : pas une seule transaction SQL BA ; token orphelin possible si l’envoi échoue après `createVerificationValue` (expire) ; clic email sans session → invalid ; cookieCache compact ≤ 5 min côté client.

**Google OAuth** : `socialProviders.google` si `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` (server-only). Callback Better Auth = `{BETTER_AUTH_URL}/api/auth/callback/google` (à déclarer dans Google Cloud). `account.accountLinking.disableImplicitLinking: true` — pas de fusion silencieuse avec un compte email existant (erreur `account_not_linked` → message UI « utilisez le mot de passe »). Email/mot de passe reste actif. `callbackURL` = `next` validé ; intention favori via `sessionStorage` avant le redirect.

**Vérification email (credential)** : `emailAndPassword.requireEmailVerification: true` + `emailVerification.sendVerificationEmail` (Resend, même `RESEND_*` que le reset). `sendOnSignIn: true` (renvoi au login non vérifié) ; `sendOnSignUp` **non** forcé à `true` (évite un mail sur signup Google). `autoSignInAfterVerification: false` → connexion classique après le lien. Jeton = JWT BA (`expiresIn` 1 h). `callbackURL` = `/account/verify-email?confirmed=1&next=…` (erreurs BA en `?error=`). Après succès : `afterEmailVerification` révoque **uniquement** les sessions de ce user (erreur **propagée** si échec — pas d’avalement silencieux ; pas de DELETE massif au déploiement). **Authz app** : `getAccountAuthState` lit la session avec `disableCookieCache: true` et refuse `emailVerified !== true` (cookie cache compact 5 min ne doit pas autoriser favoris/carnets). Côté client : `verifiedAuthUserId`. **Pas** de migration `emailVerified = true`. Comptes historiques non vérifiés : message explicite + renvoi à la prochaine connexion. Sonde ALS + 503 sur `/sign-up/email` et `/send-verification-email` si Resend échoue.

**Révocation sessions (ops, manuelle)** : le gate serveur suffit pour bloquer l’accès privé. Pour accélérer la régularisation UX (cookie client ≤ 5 min / TTL session), ops peut exécuter manuellement `DELETE FROM "session" WHERE "userId" IN (SELECT id FROM "user" WHERE "emailVerified" = false)` — **jamais** auto par l’app ; ne touche ni users, ni favoris, ni carnets.

**Reset mot de passe (Resend)** : `emailAndPassword.sendResetPassword` → API HTTP Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`). Jeton verification `reset-password:*` : **1 h**, **usage unique** (`consumeVerificationValue` au POST reset) ; `revokeSessionsOnPasswordReset: true`. **Pas** de `advanced.backgroundTasks.handler` : envoi **await** dans la requête (Vercel). BA 1.7.4 avale les erreurs d’envoi dans `runInBackgroundOrAwait` → wrapper `POST /api/auth/*` + sonde ALS + cooldown 30 s : **503 uniforme** si Resend absent / en panne (pas de faux succès, pas d’énumération via lookup différentiel). `redirectTo` = `/account/reset-password` (relatif). **Gating** : pages forgot/reset dès Resend prêt (`isPasswordResetDeliveryReady`, test contrôlé via URL) ; lien login public seulement avec `DETOUR_PASSWORD_RESET_ENABLED=true` (`isPasswordResetPublicLinkEnabled`). Hors prod = stub logs **sans** URL/jeton. **Prod** : `BETTER_AUTH_URL=https://detour.website` (ne pas s’appuyer sur `VERCEL_URL`) ; bascule via `BETTER_AUTH_TRUSTED_ORIGINS` si besoin. Ne pas modifier `BETTER_AUTH_SECRET` pour le reset.

**IP (Vercel)** : `advanced.ipAddress.ipAddressHeaders = ["x-vercel-forwarded-for", "x-real-ip"]` (en-têtes fournis/normalisés par Vercel ; BA n’accepte une chaîne multi-valeurs que via `trustedProxies`, non configuré). Local / test sans ces en-têtes → fallback BA `127.0.0.1`. **À vérifier sur Vercel** : présence réelle de ces en-têtes sur `/api/auth/*` et clé de budget par IP client.

**Nettoyage** : BA prune les lignes dont `lastRequest` est hors de la plus longue fenêtre configurée ; index `"rateLimit_lastRequest_idx"` pour ce DELETE.

**Déploiement** : **1)** appliquer la migration `20261004180000_create_better_auth_rate_limit` **avant** de déployer le code qui active `storage: "database"` ; **2)** déployer l’app. Retour arrière : redéployer une version `storage: "memory"` (ou sans `rateLimit` database) puis, si besoin, `dbmate down` / DROP `"rateLimit"` — les compteurs mémoire redeviennent per-instance. Ne pas activer le code database sans table.

## 9. Ajouter une nouvelle source

Exemple Ingré :

1. Adapter + mapper dans `src/infrastructure/sources/ingre-agenda/` → `DetourEvent`
2. Enregistrer dans `createDetourSyncSources()`
3. Label DB dans `DatabaseEventSourceAdapter` (`ADAPTER_LABELS`)
4. Tests mapper / adapter (+ fixtures)
5. Sync DB (cron ou POST interne)
6. Vérifier classif / dédup sur le corpus
7. **Aucun** changement requis dans `EventService`

Les nouvelles sources **alimentent la DB**. La home ne doit pas appeler leur API directement (mode `database`).

### Dates et séances : format source, fonctions partagées, modèle commun

- L'adaptateur lit son format (JSON, iCal, HTML) et produit `DetourEvent.occurrences`.
  Un calendrier structuré exploitable reste prioritaire ; ne pas le réinterpréter via sa description.
- Les fonctions de lecture réutilisables vivent dans `infrastructure/sources/shared/` :
  `wall-time.ts` convertit les heures locales avec le fuseau fourni ; `french-dates.ts`
  lit les listes explicites de jours français, vérifie leurs bornes et produit les séances date-only.
  Ces fonctions n'importent aucun adaptateur, ville ou configuration territoriale.
- L'adaptateur décide quand la lecture textuelle est pertinente. Son résultat distingue
  absence de liste, incohérence et séances résolues. Aucune récurrence ni heure n'est inventée.
  Une nouvelle source peut appeler la même fonction, sans copier la logique d'Ingré.
- Le stockage et les règles de sélection/affichage restent communs dans le modèle existant.
  Respecter le contrat `occurrences` : absent = inconnu ; `[]` = calendrier explicitement vide.
  Tester pour chaque source le changement de séance, les jours sans séance et le remplacement à la sync.

## 10. Où modifier quoi ?

| Besoin | Emplacement |
|--------|-------------|
| Classification culturelle | `domain/events/classify-event-relevance` |
| Catégorie produit | `domain/events/classify-event-category` |
| Dédup | `domain/events/deduplicate-events` |
| « Faites un détour » | `domain/editorial/select-detour-highlights` / `select-ai-detour-highlights` |
| « À prévoir » | `domain/editorial/select-planning-events` |
| Badges éditoriaux | `domain/editorial/resolve-editorial-badge` |
| Filtres temporels | `domain/time/when-filter` |
| Distance (règle) | `domain/geo/geo` |
| Shortlist IA | `application/ai/build-ai-highlight-shortlist` |
| Provider / parse / cache IA | `infrastructure/ai/` |
| Sync | `application/event-sync/` |
| Schéma / SQL | `infrastructure/db/` + `db/migrations/` |
| Source spécifique | `infrastructure/sources/<source>/` |
| Chargement home | `app/_server/load-home-page.ts` |
| Chargement explorer | `app/_server/load-explorer-page.ts` |
| UI home | `features/home/` |
| UI explorer | `features/explorer/` |
| Shell layout | `components/layout/` |

## 11. Dette / écarts code actuel ↔ conventions

Points **connus**, à traiter opportunément — **pas** dans ce document comme patch à appliquer.

Ce sont des **écarts au modèle cible** (§13). Ils **ne constituent pas** des précédents architecturaux pour le nouveau code : ne pas les étendre ni les reproduire.

- **`ORLEANS_CENTER`** et fallbacks Saran/Ingré dans `domain/geo/geo.ts` — ancre territoire dans le domaine générique.
- **`V1_COMMUNES`** dans `domain/geo/v1-communes.ts` — référentiel produit V1 dans le domaine.
- **Prompt IA** hardcodé « autour d’Orléans » (`infrastructure/ai/openai-highlight-assessment.provider.ts`).
- **Mapado Chécy** — tenant / job availability V1 (`mapado-config`, enrichment).
- **Debug Saran** encore branché dans `EventService` / `UpcomingEventsResult` (+ panneau debug UI).
- **Ports** (`EventSourceAdapter`, providers IA, …) encore placés sous `infrastructure/` — cible §13.4 : cœur applicatif.
- **`src/data`** = view models UI (`EventItem`, …) malgré le nom « data ».
- Chemin home **`live`** encore supporté (`DETOUR_EVENT_SOURCE` absent/`live`) : composite Orléans+Saran + cache ingestion. Production = `database`.
- `createHomeEventSource` vit dans `create-detour-event-source.ts` (pas de fichier `create-home-event-source.ts` dédié).
- Scripts `scripts/*.mts` et audits V1 : outils internes/debug, hors chemin produit.

## 12. Fichiers clés

| Fichier | Rôle |
|---------|------|
| `src/app/page.tsx` | Point d’entrée home minimal + `revalidate` ISR 6h |
| `src/app/explorer/page.tsx` | Point d’entrée Explorer + `revalidate` ISR 6h |
| `src/app/_server/load-home-page.ts` | Page loader public Home (cache) — pas d’auth ni Explorer |
| `src/app/_server/load-explorer-page.ts` | Page loader public Explorer (cache) — pas Radar / IA |
| `src/application/home/get-public-home-data.ts` | Snapshot slim Radar + materialize IA |
| `src/application/explorer/get-public-explorer-initial-page.ts` | Première page Explorer (weekend, 12) |
| `src/config/public-territory.ts` | Slug territoire V1 partagé (caches publics, sans effets de bord) |
| `src/infrastructure/next-public-home-cache.ts` | Data Cache Home + invalidation tag |
| `src/infrastructure/next-public-explorer-cache.ts` | Data Cache Explorer + invalidation tag (indépendant du module Home) |
| `src/features/home/components/HomePage.tsx` | Composition UI home (hero, Radar, compte guest, session, modales) |
| `src/features/explorer/components/ExplorerPage.tsx` | Composition UI Explorer (filtres, grille, session, modales ; `id="explorer"` sur la grille) |
| `src/components/personal/usePersonalData.ts` | Favoris IDs + état carnets partagés Home/Explorer/frise : loads, fusion, ops locales |
| `src/components/personal/useEventPersonalActions.ts` | Interactions favoris / détail / carnets / auth différée (Home ↔ Explorer) |
| `src/features/frise/hooks/useFrisePersonalData.ts` | Orchestration frise : contenus favoris/carnet, loading ; délègue IDs/carnets |
| `src/lib/stacked-dialog.ts` | Pile Escape + scroll lock partagés ; restauration de focus |
| `src/lib/use-stacked-dialog-lifecycle.ts` | Hook cycle de vie modales/panneaux (F2 it.1 : scroll, Échap, focus) |
| `src/components/event/` | UI événement partagée (modal, formatWhen, pastilles, cards helpers) |
| `src/features/explorer/hooks/useExplorerEvents.ts` | Orchestration async Explorer (client) |
| `src/app/actions/load-explorer-events.ts` | Server action Explorer (filtres + pagination) |
| `src/application/event.service.ts` | Orchestrateur métier / IA |
| `src/application/event-sync/run-detour-event-sync.ts` | Entrée sync Detour |
| `src/application/event-sync/sync-event-source.ts` | Sync une source → PG |
| `src/application/explorer/list-explorer-events.ts` | Use case Explorer |
| `src/infrastructure/create-detour-event-source.ts` | `createHomeEventSource` + live composite |
| `src/infrastructure/create-detour-sync-sources.ts` | Liste adapters sync |
| `src/infrastructure/sources/database/database-event-source.adapter.ts` | Lecture PG home |
| `src/domain/events/event.ts` | Modèle `DetourEvent` |
| `src/config/event-source-config.ts` | Flag `live` \| `database` |
| `db/migrations/20260906120000_create_events_and_source_syncs.sql` | Schéma |
| `vercel.json` | Cron sync 05:00 UTC |

---

## 13. Conventions normatives — monolithe modulaire

Ces règles guident **toute évolution future**. Elles décrivent la direction ; le code actuel peut encore diverger (écarts listés §11).

### 13.1 Forme du produit

- **Un** monolithe Next.js modulaire.
- **Pas** de microservices.
- **Pas** de Clean Architecture cérémoniale (pas de couches pour le plaisir).
- **Pas** de DDD inutile (ubiquitous language utile ; agrégats/bounded contexts cérémoniels non requis).

### 13.2 Direction des dépendances

```
features/<feature> ──► data / config / domain (fonctions pures utiles au rendu)
     │                  (+ application en lecture limitée aujourd’hui — pas de use cases depuis le rendu)
components/layout ──► idem (shell global)
     │
app (composition root) ──► application + infrastructure + features + components
     │
application ──► domain
     │            ▲
     │            │
infrastructure ───┘  (implémente les contrats du cœur)
```

| Couche | Peut dépendre de | Ne dépend jamais de |
|--------|------------------|---------------------|
| **domain** | (stdlib / types purs) | `app`, `components`, `features`, `infrastructure`, Next |
| **application** | `domain` ; ports du cœur ; (pragmatiquement aujourd’hui : infra — à réduire via ports §13.4) | `components`, `features`, React/Next runtime dans les use cases |
| **infrastructure** | `domain`, `application` (contrats / types d’orchestration) | `components`, `features` |
| **app** | `application`, `infrastructure`, `features`, `components`, `config` | — (composition root) |
| **features** | types / view-models UI (`data`), config d’affichage, **fonctions métier pures** du domain lorsqu’elles sont réellement utiles au rendu ; `components/layout` pour le shell | **`infrastructure`** ; **use cases** application (pas d’appel direct) ; **internals d’une autre feature** |
| **components** (layout) | idem features (shell uniquement) | **`infrastructure`** ; use cases application ; internals `features/*` |

**Important — `infrastructure → application/domain` n’est pas une violation.**  
C’est une dépendance **vers l’intérieur** : l’infra implémente ou consomme des contrats du cœur. Ne pas la traiter comme une inversion à « corriger ».

**`app` a le droit** d’assembler application + infrastructure (composition root) : factories, providers, page loaders, routes.

**Couche = responsabilité**, pas la taille du fichier ni le fait qu’une fonction soit pure. Une fonction pure peut être domain, application ou utilitaire UI selon son rôle produit.

### 13.3 Vocabulaire Détour

| Terme | Définition | Exemples Détour |
|-------|------------|-----------------|
| **Domain function** | Règle métier pure, sans I/O | `classifyEventRelevance`, `deduplicateEvents`, `selectDetourHighlights` |
| **Use case** | Opération applicative (souvent I/O + orchestration ciblée) | `listExplorerEvents`, `syncEventSource` |
| **Service** | Orchestrateur avec plusieurs dépendances / opérations cohérentes | `EventService` |
| **Page loader** | Prépare les données **propres à une page Next** ; composition pour le rendu | `app/_server/load-home-page.ts` — **ce n’est pas un use case** |
| **Server action / API route** | Frontière HTTP / Next | `loadExplorerEvents`, `GET /api/cron/event-sync` |
| **Adapter** | Implémentation technique d’une source externe → `DetourEvent` | `OrleansEventAdapter`, `SaranEventAdapter` |
| **Provider** | Implémentation technique d’un service externe (IA, …) | `OpenAIHighlightAssessmentProvider` |
| **Repository** | Accès persistance | `event.repository`, `explorer-events.repository` |

Règle pratique : un fichier qui n’existe **que** pour brancher une page Next reste près de `app/` (ex. `_server/`), pas dans `application/`.

### 13.4 Ports (convention cible)

Les interfaces qui expriment un **besoin du cœur applicatif** doivent **à terme** vivre dans le cœur, idéalement :

```
application/ports/
```

On **ne crée pas** systématiquement une interface pour chaque repository ou provider. Un port s’introduit lorsqu’il exprime un **contrat stable** dont le cœur a réellement besoin **indépendamment** d’une implémentation technique.

Exemples de candidats (quand le découplage le justifie) :

- source d’événements (`EventSource` / équivalent de `EventSourceAdapter`)
- `HighlightAssessmentProvider`
- interfaces repository **seulement** lorsqu’un vrai découplage devient utile

**Aujourd’hui** : plusieurs ports vivent encore sous `infrastructure/` (voir §11).  
**Cible** : les y laisser n’est plus la convention pour le *nouveau* code ; migration massive **non** demandée maintenant — déplacer opportunément quand on touche la zone.

### 13.5 Territoires / multi-région (convention cible)

Détour doit pouvoir servir **plusieurs territoires** (ex. Orléans, Tours) en 2027 **sans dupliquer** Radar, Explorer, ni `EventService`.

Règles :

- **Aucune** copie du produit par région.
- Le métier **générique** ne doit pas contenir de constantes Orléans / Tours / etc.
- **Territory** (domain) est un concept générique : identifiant, nom d’affichage, villes du périmètre, timezone / ancre géographique.
- Le **copywriting UI** (« autour d’Orléans », hero, textes marketing, metadata SEO, etc.) **ne fait pas** partie du modèle domain Territory — il vit en config / présentation.
- Les **valeurs** d’un territoire (config) peuvent vivre dans `config/territories/` (fichiers de config, pas de logique métier).
- Sources externes (OpenAgenda, iCal, Drupal, …) et providers de billetterie (Mapado, …) restent dans **`infrastructure/`**, branchés par wiring — **pas** mélangés dans le modèle métier Territory.

Direction conceptuelle future (ne **pas** créer ces fichiers tant qu’un seul territoire est réel) :

```
domain/territory/          → Territory, TerritoryId, TerritoryCity (concepts)
config/territories/        → orleans.ts, tours.ts, … (valeurs + copy UI si besoin)
infrastructure/            → wiring sources / providers par territoire
```

### 13.6 Règle d’introduction du deuxième territoire

**Tant qu’Orléans est le seul territoire réel :**

- pas de migration DB spéculative ;
- pas de `territory_id` « au cas où ».

**Quand un deuxième territoire devient réel :**

- introduire alors un **scope territoire explicite** ;
- revoir en conséquence events / source_syncs / Explorer / Radar / availability ;
- **zéro** duplication du produit (un monolithe, N configs / wirings).

### 13.7 Organisation front — feature-first

Le front UI suit une convention **feature-first**. La logique métier reste dans `domain` / `application` / `infrastructure` ; `features/` ne contient que de la présentation et de l’orchestration UI locale.

#### Structure cible

```
src/
├── app/                         → routes, actions, page loaders (composition)
├── features/
│   └── <feature>/
│       ├── components/          → UI propre à la feature
│       ├── hooks/               → hooks propres à la feature
│       ├── debug/               → panneaux / outils debug de la feature
│       ├── tests/               → tests UI / wiring multi-composants
│       └── <rôle>/              → modules non-React du même rôle (≥ 2 fichiers)
├── components/
│   ├── layout/                  → shell global (Header, …)
│   ├── personal/                → données perso partagées (favoris IDs + carnets)
│   ├── favorites/ · carnets/ · event/  → UI / hooks transverses
├── lib/                         → utilitaires techniques transverses
├── application/                 → use cases / mapping / orchestration métier
├── domain/                      → métier pur (aucun React)
└── infrastructure/              → adapters / DB / providers / externe
```

#### Règles

| Emplacement | Contenu |
|-------------|---------|
| `features/<feature>/components` | Composants spécifiques à une feature (ex. `ExplorerSection`, `RadarEventCard`) |
| `features/<feature>/hooks` | Hooks spécifiques (ex. `useExplorerEvents`) — **pas** mélangés dans `components/` |
| `features/<feature>/debug` | Debug UI de la feature (ex. `EventsDebugPanel`) |
| `features/<feature>/tests` | Tests UI / intégration de la feature |
| `components/layout` | Shell global partagé (navigation, chrome) |

**Local first, promote when reused.**  
Un composant reste dans sa feature tant qu’il n’a **pas** au moins **deux consommateurs réels dans des features différentes**. Pas de dossier `shared` anticipé.

**Pas d’import direct entre internals de features.**  
`features/a` ne doit pas importer `features/b/components/...`. Si un partage devient nécessaire : signaler le besoin, puis **promouvoir** seulement si le double usage est réel (layout global ou extraction justifiée) — ne pas créer de shared prématuré.

**Distinction des couches :**

| Zone | Rôle |
|------|------|
| `features` / `components` | UI React, interaction, copy de présentation |
| `application` | Use cases, mapping vers view-models, orchestration métier |
| `domain` | Règles métier pures, aucun React |
| `infrastructure` | Adapters, DB, IA providers, sources externes |
| `lib` | Utils techniques transverses (`cn`, `captureProductEvent` no-op — PostHog désactivé, …) |

Le **copy / wording de présentation** (ex. explications de pastilles éditoriales) reste dans la feature, pas dans `domain`.

#### Intérieur d’une feature

Objectif : en ouvrant `features/<feature>/`, retrouver vite composants, hooks, modèles de présentation, logique d’interaction, config visuelle et contenus éditoriaux — sans arborescence mécanique.

**Critères de placement**

| Emplacement | Quand |
|-------------|--------|
| `components/` | Composants React de la feature |
| `hooks/` | Hooks React (jamais mélangés dans `components/`) |
| `debug/` | Panneaux / outils debug UI |
| Dossier nommé par **rôle métier** de la feature (ex. `timeline/`, `scroll/`, `editorial/`, `auth/`, `groups/`) | Au moins **deux** modules non-React du même rôle |
| Racine de la feature (ou à côté de son unique consommateur) | Un seul module d’un rôle donné — **pas** de dossier `types/`, `data/`, `utils/` ou `shared/` à un fichier |

Les types locaux restent dans le module propriétaire. Ne pas créer de `types.ts` uniquement pour vider d’autres fichiers.

**Composants de feature**

- Garder à la racine de `components/` les composants de page ou de section. Regrouper dans un dossier nommé une famille cohérente de composants (par exemple `components/cards/`).
- Nommer les fichiers selon leur rôle réel. Éviter les fichiers fourre-tout `Primitives`, `Utils` ou `Shared` qui réunissent affichage, interactions et règles sans responsabilité claire.
- Garder les variantes produit explicites lorsque leurs compositions diffèrent. Ne pas créer de composant universel à options pour Radar, Explorer, compte et frise.
- Extraire une responsabilité lorsqu’un composant cumule plusieurs parcours ou interactions difficiles à modifier ensemble. La longueur du fichier est un **signal de revue**, pas un quota de lignes à contourner par déplacement.
- Garder les fonctions pures proches de leur propriétaire ; utiliser `.tsx` pour les fichiers contenant du JSX et `.ts` pour ceux qui n’en contiennent pas. Ne pas créer un fichier par petite fonction.
- Ne promouvoir un composant dans `src/components/` que selon la règle existante des consommateurs réels dans plusieurs features.

**Noms de fichiers**

- Composants React : `PascalCase.tsx` ; préfixe feature déjà en place (`Account*`, `Frise*`) conservé.
- Modules non-React : `kebab-case.ts` (ex. `frise-scroll-mark.ts`, `safe-account-next-path.ts`).
- Pas de `utils.ts` / `helpers.ts` fourre-tout ; le nom doit dire le rôle.

**Tests**

- Unités pures : colloquer `foo.test.ts` à côté de `foo.ts`.
- Suites UI / wiring multi-composants : `tests/`.
- Les deux coexistent. Ne pas déplacer un test « pour uniformiser » s’il est déjà clair.

**Promotion (partage entre features)**

1. Interdit : importer les internals d’une autre feature (`features/a` ↛ `features/b/components/...`).
2. Autorisé seulement si **≥ 2 features** consomment réellement le même module.
3. Destination = plus petit lieu partagé déjà prévu : shell → `components/layout` ; sinon module dédié au bon niveau (`components/…` UI partagée, `lib/` utils techniques). **Pas** de `features/shared` anticipé.
4. Mettre à jour **tous** les imports vers le nouvel emplacement. Interdit de laisser un réexport « alias » sur l’ancien chemin pour masquer un déplacement incomplet.
5. Pas de barrel export généralisé (`index.ts` qui réexporte toute la feature).
