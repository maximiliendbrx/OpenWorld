-- HorizonsGPX : service entièrement gratuit pour le moment (aucune limite de parcours enregistrés).
-- Désactive la limite « 3 parcours » du plan gratuit appliquée côté serveur par public-launch.sql.
alter table public.openworld_documents disable trigger openworld_free_limit;

-- Pour réactiver les abonnements plus tard :
-- alter table public.openworld_documents enable trigger openworld_free_limit;
-- puis SUBSCRIPTIONS_ENABLED = true dans src/plan.ts et proOuvert: true dans public/legal-config.js.
