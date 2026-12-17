-- HorizonsGPX : autorise la synchronisation des dossiers personnels de chaque compte.
-- À exécuter dans le SQL Editor Supabase avant de déployer le code correspondant.
-- Cette modification ne supprime ni ne change les données existantes.
begin;
alter table public.openworld_documents drop constraint if exists openworld_documents_document_key_check;
alter table public.openworld_documents add constraint openworld_documents_document_key_check check (document_key in ('draft', 'saved', 'library', 'folders'));
commit;
