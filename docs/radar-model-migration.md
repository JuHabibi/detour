# Migration du Radar vers GPT-6 Luna

OpenAI [annonce le retrait de GPT-4o mini le 14 janvier 2027](https://developers.openai.com/api/docs/deprecations). Le modèle par défaut devient `gpt-6-luna`. Une valeur non vide de `DETOUR_AI_MODEL` garde la priorité.

## Comparer avant le déploiement

Depuis la branche de migration, avec une clé serveur dans `.env.local` et après `npm ci`, lancer la commande suivante. Vérifier la destination de `DETOUR_AI_BASE_URL` si cette variable est définie.

```bash
npx tsx --env-file=.env.local scripts/compare-ai-highlight-models.mts --migration
```

La commande envoie les 43 entrées figées de septembre 2026 aux deux modèles, soit dix requêtes facturables en cas de succès. Elle ne modifie ni la base ni le cache Détour. Elle écrit le rapport dans `scripts/out/compare-ai-highlight-models-latest.json`. Une erreur fournisseur ou une couverture incomplète entraîne un code de sortie non nul. Dans ce cas, ne pas interpréter le classement comme une comparaison complète.

- Vérifier les 43 évaluations par modèle, les erreurs, les durées par lot et le coût estimé à partir de la consommation retournée. Les prix standard proviennent des fiches [Mini](https://developers.openai.com/api/docs/models/gpt-4o-mini) et [Luna](https://developers.openai.com/api/docs/models/gpt-6-luna). Un fichier local de prix peut les remplacer.
- Examiner `top10.lists` pour comparer les titres, lieux, catégories, badges, le rappel des six événements prioritaires et la qualité de l’ordre (nDCG). Le référentiel V2 est provisoire. Le corpus ancien et les scores déterministes neutralisés ne reproduisent pas la Home du jour.
- Relire les justifications dans `perEvent` face aux fiches sources. Vérifier les nouvelles entrées, les sorties et les affirmations de rareté ou d’urgence. Les diagnostics automatiques restent indicatifs.

## Déploiement et retour arrière

Dans Vercel, vérifier séparément Preview et Production. Retirer une ancienne surcharge ou fixer `DETOUR_AI_MODEL=gpt-6-luna`, puis redéployer l’environnement ciblé. En Preview, l’IA est manuelle par défaut. Vérifier qu’une évaluation a bien eu lieu, car le Radar peut afficher sa sélection de secours. Les [diagnostics temporaires](radar-diagnostics.md) permettent de contrôler la couverture après une nouvelle matérialisation de la Home.

Le modèle et ses paramètres distinguent les entrées du cache. Prévoir des appels au premier chargement à froid. Le prompt V3.1 et le classement restent inchangés.

Avant le retrait, une surcharge `DETOUR_AI_MODEL=gpt-4o-mini` suivie d’un redéploiement permet un retour temporaire. Après le retrait, si le fournisseur échoue, utiliser `DETOUR_AI_MODE=manual` pour suspendre les appels automatiques pendant le diagnostic.
