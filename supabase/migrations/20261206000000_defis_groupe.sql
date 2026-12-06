/*
  # Défis du groupe — schéma initial

  Un seul groupe d'amis, sans comptes : chacun choisit son prénom au premier lancement.

  1. Tables
    - membres   : prénoms des membres du groupe
    - defis     : défis lancés (exercice P = pompes, G = gainage en secondes, S = squats)
    - resultats : tentatives des membres sur un défi (on garde toutes les tentatives, l'app affiche la meilleure)
    - seances   : chaque séance terminée, pour le fil « Aujourd'hui dans le groupe »

  2. Sécurité
    - RLS activé sur toutes les tables
    - Accès anonyme en lecture et en ajout (groupe privé partagé par lien) ;
      suppression d'un défi autorisée (l'app ne l'affiche qu'à son auteur)

  3. Temps réel
    - Les quatre tables sont ajoutées à la publication supabase_realtime
*/

create table if not exists membres (
  nom text primary key check (char_length(nom) between 1 and 24),
  created_at timestamptz not null default now()
);

create table if not exists defis (
  id uuid primary key default gen_random_uuid(),
  par text not null references membres(nom) on update cascade on delete cascade,
  exercice text not null check (exercice in ('P', 'G', 'S')),
  valeur integer not null check (valeur > 0),
  created_at timestamptz not null default now()
);

create table if not exists resultats (
  id uuid primary key default gen_random_uuid(),
  defi_id uuid not null references defis(id) on delete cascade,
  membre text not null references membres(nom) on update cascade on delete cascade,
  valeur integer not null check (valeur >= 0),
  created_at timestamptz not null default now()
);

create table if not exists seances (
  id uuid primary key default gen_random_uuid(),
  membre text not null references membres(nom) on update cascade on delete cascade,
  exercice text not null check (exercice in ('P', 'G', 'S')),
  valeur integer not null check (valeur >= 0),
  refus integer not null default 0 check (refus >= 0),
  created_at timestamptz not null default now()
);

create index if not exists resultats_defi_idx on resultats (defi_id);
create index if not exists seances_date_idx on seances (created_at desc);

alter table membres enable row level security;
alter table defis enable row level security;
alter table resultats enable row level security;
alter table seances enable row level security;

create policy "membres lisibles" on membres for select to anon, authenticated using (true);
create policy "membres ajoutables" on membres for insert to anon, authenticated with check (true);

create policy "defis lisibles" on defis for select to anon, authenticated using (true);
create policy "defis ajoutables" on defis for insert to anon, authenticated with check (true);
create policy "defis supprimables" on defis for delete to anon, authenticated using (true);

create policy "resultats lisibles" on resultats for select to anon, authenticated using (true);
create policy "resultats ajoutables" on resultats for insert to anon, authenticated with check (true);

create policy "seances lisibles" on seances for select to anon, authenticated using (true);
create policy "seances ajoutables" on seances for insert to anon, authenticated with check (true);

do $$
begin
  alter publication supabase_realtime add table membres, defis, resultats, seances;
exception when duplicate_object then null;
end $$;
