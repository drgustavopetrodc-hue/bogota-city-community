# Bogota City Community

Portal ciudadano para el servidor de simulacion ER:LC. Incluye inicio de sesion
con Discord, registro de ciudadanos y operaciones bancarias respaldadas por
PostgreSQL.

## Requisitos

- Node.js 18.17 o posterior
- PostgreSQL
- Una aplicacion OAuth de Discord con el callback
  `http://localhost:3000/api/auth/callback/discord`

## Configuracion local

1. Instala las dependencias con `npm install`.
2. Crea un archivo `.env` en la raiz del proyecto:

   ```env
   DATABASE_URL="postgresql://usuario:contrasena@localhost:5432/bogota_city"
   NEXTAUTH_URL="http://localhost:3000"
   NEXTAUTH_SECRET="genera-un-secreto-largo-y-aleatorio"
   DISCORD_CLIENT_ID="id-de-tu-aplicacion"
   DISCORD_CLIENT_SECRET="secreto-de-tu-aplicacion"
   ```

3. Sincroniza el esquema de Prisma y genera el cliente:

   ```bash
   npx prisma db push
   npx prisma generate
   ```

4. Inicia el sitio en modo desarrollo:

   ```bash
   npm run dev
   ```

Abre `http://localhost:3000`. Las operaciones de registro y economia requieren
una sesion valida de Discord y una base de datos configurada.

## Estructura del código

```
src/
  app/            layout (fuentes + fondo de mariposas), page, estilos globales y API
  components/
    ButterflyBackground.tsx   fondo animado (canvas) de mariposas amarillas
    Navigation.tsx            cabecera y barra inferior móvil
    CitizenCard.tsx           credencial (posiciones calibradas sobre la imagen)
    ui.tsx / icons.tsx        campos, avisos, estados vacíos e iconos
    sections/                 Inicio, Cédula y Economía
  hooks/useCitizen.ts         sesión, registro de cédula y operaciones bancarias
  lib/                        tipos y funciones de formato
```

Para ajustar las mariposas, edita `ButterflyBackground.tsx` (cantidad: `target`,
velocidad: `speed`, tamaño: `scale`). Los colores del sitio están en `tailwind.config.ts`.
