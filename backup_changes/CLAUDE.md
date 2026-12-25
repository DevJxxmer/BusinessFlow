# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proyecto

BusinessFlow — panel local para gestionar un negocio/empresa. Etapa 1: shell de producto + dashboard financiero con datos mock locales y Supabase opcional para producción.
UI en español. Stack: React 19, TypeScript, Vite, Lucide React y CSS (responsive). Lenguaje visual: verde profundo / lima suave / fondo claro, tipografías DM Sans y Space Grotesk.

## Comandos

| Tarea | Comando |
|-------|---------|
| Instalar dependencias | `npm install` |
| Servidor de desarrollo | `npm run dev` |
| Lint (oxlint) | `npm run lint` |
| Type-check + build de producción | `npm run build` |
| Previsualizar build de producción | `npm run preview` |
| Todas las pruebas (modo CI) | `npm run test` |
| Pruebas en modo observador | `npm run test:watch` |
| Un archivo de pruebas | `npm run test -- src/Finance.test.tsx` |
| Pruebas por patrón | `npm run test -- -t "nombre de la prueba"` |
| Todo el CI local | `npm run ci` |

Nota: `npm run build` ejecuta `tsc -b && vite build`, por lo que el type-check es parte del build. Con `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `erasableSyntaxOnly` y `verbatimModuleSyntax` activos, los imports y parámetros sin uso fallan la compilación.

## Arquitectura (vista de alto nivel)

- `src/main.tsx`: bootstrap con `StrictMode` + `<ErrorBoundary>`, monta `App` desde `./AppFixed.tsx` (import con extensión `.tsx` explícita).
- `src/AppFixed.tsx`: componente `App` único con sub-componentes en línea: pantallas públicas (`WelcomeScreen`, `LoginScreen`, `SignupScreen`, `ProjectScreen`) y vistas (`Dashboard`/Resumen, `FinancePage`, `InventoryPage`, `AgendaPage` + `AgendaModal`, `SettingsPage` con modal de migración, `TransactionModal`, `ProductModal`, `MovementModal`).
- `src/components/TransactionModal.tsx`: modal de registro de operaciones (ingreso, ingreso simple, ingreso especial, gasto). Maneja `saleItems` (productos con variantes opcionales) y `specialShirtItems` (camisetas por referencia/talla/color).
- `src/components/SpecialInventory/`: página y componentes del inventario especial de camisetas (`CamisetasPage`, `ShirtModalFrame`, `ShirtColorForm`, `ShirtSizeRow`, `ShirtInventorySummary`).
- `src/App.tsx`: código legacy comentado, excluido del build en `tsconfig.app.json` e ignorado por oxlint. No tocar salvo que la migración a `AppFixed.tsx` esté confirmada como completa.
- `src/App.css`: hoja de estilos única. La landing `WelcomeScreen` usa tema azul oscuro/navy con sobrescrituras scoped bajo `.welcome-screen` al final del archivo; el resto de la app conserva la paleta verde. No añadir `overflow-y:auto` a `.welcome-screen`: rompe el `IntersectionObserver` de `useLandingEffects` (viewport root) y crea una segunda scrollbar.
- `src/lib/supabase.ts`: cliente Supabase (`supabase` es `null` si faltan las variables de entorno) y funciones tipadas: auth, proyectos, productos, movimientos de inventario, transacciones financieras (RPC `create_sale_transaction`, `delete_sale_transaction`, `create_compound_sale_transaction`), agenda, ajustes de usuario e inventario especial de camisetas (`apply_shirt_movements`, `create_shirt_sale_transaction`, `getShirtReferenceStock`).
- Persistencia: localStorage mock (`businessflow:selectedProject`, `transactions`, `products`, `entries`, `exits`, `agenda`) y ajustes por cuenta en `businessflow:settings:<userId>` más la tabla `user_settings` de Supabase cuando está configurado; cargan al login y se guardan permanentemente por usuario.
- `supabase/schema.sql`: esquema completo con RLS, funciones `is_project_member` / `is_project_admin` y funciones RPC.
- Migraciones pendientes en `supabase/migrations/` (aplicar en orden de fecha, solo las que falten):
  - `20261218_add_shirts_inventory.sql`
  - `20261218_products_unique_active_code.sql`
  - `20261219_atomic_shirt_stock.sql`
  - `20261220_shirt_sizes_and_colors.sql`
  - `20261221_shirt_sale_transactions.sql`
  - `20261222_product_color_variants.sql`
  - `20261223_compound_sales.sql`
  - `20261224_compound_shirt_sales.sql`
- Pruebas: Vitest + happy-dom + Testing Library; `src/setupTests.ts` importa `@testing-library/jest-dom`. Suites: `src/App.test.tsx`, `src/Finance.test.tsx`, `src/InventoryStock.test.tsx`, `src/components/SpecialInventory/CamisetasPage.test.tsx`.

## Reglas del workspace (`.github/copilot-instructions.md`)

- Idioma visible de la interfaz: español.
- Stack actual: React, TypeScript, Vite, Lucide React y CSS responsive.
- Validar con `npm run lint` y `npm run build`.
- Mantener los módulos separados: dashboard/resumen, finanzas, inventario, agenda y configuración.
- Datos de la primera etapa: mock locales. No añadir integraciones ni credenciales hasta definir el modelo de datos.
- Preservar el lenguaje visual existente: verde profundo, lima suave, fondo claro, DM Sans / Space Grotesk.
- Priorizar accesibilidad, estados de carga/vacío, responsive y controles accionables.

## Supabase (datos de producción)

1. Crear un proyecto en Supabase.
2. Ejecutar `supabase/schema.sql` en el SQL Editor.
3. Copiar `.env.example` → `.env.local` y completar `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
4. Probar registro e inicio de sesión desde la UI; confirmar correo si Supabase lo exige.
5. Aplicar migraciones pendientes en `supabase/migrations/` en orden de fecha, solo las que falten.
6. Reemplazar gradualmente la persistencia local por consultas Supabase ligadas al usuario autenticado + `project_id`.

No commitear `.env.local` ni exponer la clave `service_role` en el frontend.

## CI / Despliegue

- CI (`.github/workflows/ci.yml`): push/PR a `main`/`master` → `npm ci` → `npm run lint` → `npm run build` → `npm run test`.
- Despliegue (`.github/workflows/deploy.yml`): push a `main`/`master` → build → despliegue en Vercel mediante `amondnet/vercel-action@v20`.
  - Secretos del repositorio: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.
  - Variables de entorno de Vercel: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
  - `vercel.json` sirve la salida estática desde `dist/`.

## Notas de desarrollo

- Meta declarada: separación de módulos (hoy conviven en `AppFixed.tsx`).
- `npm run test` ejecuta vitest en modo de solo ejecución; `npm run test:watch` en modo observador durante el desarrollo.
- El build de producción genera `dist/`; `npm run preview` lo sirve localmente para validar el cambio en la app real.
- `.env.local` está en `.gitignore` y no debe subirse al repositorio.
- Archivos temporales fuera del alcance del producto: `scripts/fix_transaction_modal.py`, `temp_transaction_modal.txt` (no formar parte de commits de funcionalidad).
- Las funciones RPC `create_sale_transaction` y `create_compound_sale_transaction` esperan el parámetro `target_project_id` (no `p_project_id`).
- Las ventas normales (ingreso, ingreso simple) operan sobre un `product_id` directo (padre o variante). La selección obligatoria de variante/color solo aplica al ingreso especial (camisetas).
- El stock se calcula en Supabase como `entradas - salidas` agrupado por `product_id`. Si una entrada se registra bajo el producto padre y la venta se intenta sobre una variante (o viceversa), el stock aparecerá como 0 porque son UUIDs distintos.
