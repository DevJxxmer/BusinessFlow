-- Tablas para Inventario Especial de Camisetas
-- 1. Referencias de Camisetas
create table if not exists public.shirt_references (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

-- 2. Colores registrados por proyecto (para reutilización)
create table if not exists public.shirt_colors (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  hex_code text not null,
  created_at timestamptz not null default now()
);

-- 3. Variantes de stock (Talla + Color + Cantidad)
create table if not exists public.shirt_variants (
  id uuid primary key default gen_random_uuid(),
  reference_id uuid not null references public.shirt_references(id) on delete cascade,
  color_id uuid not null references public.shirt_colors(id),
  size text not null, -- S, M, L, XL
  stock integer not null default 0 check (stock >= 0),
  updated_at timestamptz not null default now()
);

-- 4. Historial de movimientos (Entradas/Salidas/Ajustes)
create table if not exists public.shirt_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.shirt_variants(id) on delete cascade,
  type text not null check (type in ('entry', 'exit', 'adjustment')),
  quantity integer not null,
  reason text,
  created_at timestamptz not null default now()
);

-- RLS
alter table public.shirt_references enable row level security;
alter table public.shirt_colors enable row level security;
alter table public.shirt_variants enable row level security;
alter table public.shirt_movements enable row level security;

create policy "members can read shirts" on public.shirt_references for select using (public.is_project_member(project_id));
create policy "members can manage shirts" on public.shirt_references for all using (public.is_project_member(project_id));

create policy "members can read colors" on public.shirt_colors for select using (public.is_project_member(project_id));
create policy "members can manage colors" on public.shirt_colors for all using (public.is_project_member(project_id));

create policy "members can read variants" on public.shirt_variants for select using (exists (select 1 from public.shirt_references where id = reference_id and public.is_project_member(project_id)));
create policy "members can manage variants" on public.shirt_variants for all using (exists (select 1 from public.shirt_references where id = reference_id and public.is_project_member(project_id)));

create policy "members can read shirt movements" on public.shirt_movements for select using (exists (select 1 from public.shirt_variants join public.shirt_references on shirt_variants.reference_id = shirt_references.id where shirt_variants.id = variant_id and public.is_project_member(project_id)));
create policy "members can manage shirt movements" on public.shirt_movements for all using (exists (select 1 from public.shirt_variants join public.shirt_references on shirt_variants.reference_id = shirt_references.id where shirt_variants.id = variant_id and public.is_project_member(project_id)));
