-- La unicidad de (project_id, code) pasaba por todas las filas, incluidos los
-- productos eliminados (soft delete con active = false). Eso impedía volver a
-- usar el código de un producto ya eliminado. Ahora la restricción solo aplica
-- a productos activos.

-- 1. Quitar la restricción única de la tabla.
alter table public.products
  drop constraint if exists products_project_id_code_key;

-- 2. Crear un índice único parcial que solo cubre productos activos.
create unique index if not exists products_active_code_unique
  on public.products (project_id, code) where active;