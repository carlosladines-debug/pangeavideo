# Guía de despliegue SaaS: Vercel + Supabase + Polar (Ecuador)

Esta guía te lleva en ~10 minutos de tu proyecto local a la web pública con **login real**, **3 renders gratuitos en PostgreSQL** y **cobros globales en USD vía Polar** (\$4.99/mes y \$39.99/año) con pagos a tu cuenta en Ecuador.

---

## Paso 1: Crear base de datos y Auth en Supabase (gratis)

1. Entra a [supabase.com](https://supabase.com) y crea un proyecto nuevo.
2. Ve a **SQL Editor → New Query**, pega todo el contenido de `supabase/schema.sql` y pulsa **Run**.
   - Crea la tabla `public.profiles` con RLS estricto, el trigger automático de 3 renders gratis al registrarse y la función atómica `consume_render_credit`.
3. *(Opcional)* En **Authentication → Providers**, activa **Google** si deseas login con 1 clic.
4. En **Project Settings → API**, copia:
   - `Project URL` → `VITE_SUPABASE_URL` y `SUPABASE_URL`
   - `anon public key` → `VITE_SUPABASE_ANON_KEY`
   - `service_role secret` → `SUPABASE_SERVICE_ROLE_KEY` *(solo servidor, nunca pública)*

---

## Paso 2: Crear suscripciones en Polar (`polar.sh`)

1. Crea tu cuenta en [polar.sh](https://polar.sh) y completa el onboarding de pagos para **Ecuador** (Stripe Connect Express → cuenta bancaria en Ecuador).
2. Crea dos productos de tipo **Subscription (Recurring)**:
   - **Pangea Video Studio Pro (Mensual)** — `\$4.99 USD / month` → copia su `Product ID` (`POLAR_PRODUCT_ID_MONTHLY`).
   - **Pangea Video Studio Pro (Anual)** — `\$39.99 USD / year` → copia su `Product ID` (`POLAR_PRODUCT_ID_ANNUAL`).
3. En **Settings → Developers → Organization Access Tokens**, genera un token con permiso `checkouts:write` → `POLAR_ACCESS_TOKEN`.
4. En **Settings → Webhooks → Add Endpoint**:
   - URL: `https://TU-DOMINIO.vercel.app/api/polar-webhook`
   - Eventos: `subscription.created`, `subscription.active`, `subscription.updated`, `subscription.canceled`, `subscription.revoked`, `order.paid`
   - Copia el **Signing Secret** → `POLAR_WEBHOOK_SECRET`.

*(Ya incluimos `/terminos.html`, `/privacidad.html` y `/reembolsos.html` listos para la verificación de Polar).*

---

## Paso 3: Configurar variables y desplegar en Vercel

1. Sube el proyecto a GitHub o impórtalo en [vercel.com](https://vercel.com) (o despliega con `vercel --prod`).
2. En **Vercel Project → Settings → Environment Variables**, agrega las variables de `.env.example`:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `POLAR_API_BASE` = `https://api.polar.sh/v1`
   - `POLAR_ACCESS_TOKEN`
   - `POLAR_WEBHOOK_SECRET`
   - `POLAR_PRODUCT_ID_MONTHLY`
   - `POLAR_PRODUCT_ID_ANNUAL`
   - `APP_URL` = `https://TU-DOMINIO.vercel.app`
3. En Supabase → **Authentication → URL Configuration**, añade `https://TU-DOMINIO.vercel.app` como **Site URL** y **Redirect URL**.
4. Haz **Redeploy** en Vercel y ¡listo!

---

## Endpoints Serverless incluidos en `api/`

| Ruta | Método | Función |
| :--- | :---: | :--- |
| `/api/entitlement` | `GET` | Consulta perfil, renders restantes y estado Pro del usuario autenticado |
| `/api/consume-render` | `POST` | Verifica y descuenta atómicamente 1 render de prueba (o permite ilimitado si es Pro) |
| `/api/create-checkout` | `POST` | Genera sesión de checkout en Polar (\$4.99/mes o \$39.99/año) vinculada al `supabase_user_id` |
| `/api/polar-webhook` | `POST` | Valida firma HMAC-SHA256 de Polar y activa/actualiza/cancela Pro en Supabase automáticamente |
