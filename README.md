# Bogota City Community

Portal ciudadano para el servidor de simulacion ER:LC. Incluye inicio de sesion
con Discord, registro de ciudadanos y operaciones bancarias compartidas con el
bot mediante SQLite.

## Requisitos

- Node.js 22.13 o posterior
- SQLite con el adaptador `better-sqlite3` de Prisma; los datos se guardan en
  `bot/data/bot.db`
- Una aplicacion OAuth de Discord con el callback
  `http://localhost:3000/api/auth/callback/discord`

## Configuracion local

1. Instala las dependencias con `npm install`.
2. Copia `.env.example` a `.env` y configura las credenciales de Discord:

   ```env
   DATABASE_URL="file:./bot/data/bot.db"
   NEXTAUTH_URL="http://localhost:3000"
   NEXTAUTH_SECRET="genera-un-secreto-largo-y-aleatorio"
   DISCORD_CLIENT_ID="id-de-tu-aplicacion"
   DISCORD_CLIENT_SECRET="secreto-de-tu-aplicacion"
   DISCORD_GUILD_ID="id-del-servidor"
   ```

3. Sincroniza el esquema de Prisma y genera el cliente:

   ```bash
   npm run db:sync
   npx prisma generate
   ```

4. Inicia el sitio en modo desarrollo:

   ```bash
   npm run dev
   ```

Abre `http://localhost:3000`. Las operaciones de registro y economia requieren
una sesion valida de Discord y una base de datos configurada.

El escritorio inicia vacío; el botón de Windows abre el menú flotante de
aplicaciones. Los accesos directos se muestran sobre el fondo. En
**Configuración** puedes cambiar el fondo, activar o desactivar las mariposas y
elegir qué aplicaciones fijar en la barra de tareas. Estas preferencias se
guardan localmente en el navegador; el fondo predeterminado está en
`public/images/desktop-default.png`.

En pantallas de celular, el portal usa una cuadrícula de aplicaciones y una
navegación inferior, con fondo azul y mariposas en lugar del fondo de escritorio
predeterminado. También se puede elegir una imagen personalizada desde
Configuración; esa preferencia permanece en el dispositivo y navegador actuales.

## WhatsApp, grupos y llamadas

WhatsApp admite conversaciones privadas, grupos de texto y llamadas de voz
individuales y grupales. Las llamadas grupales admiten hasta seis participantes
por llamada; en grupos más grandes se eligen las personas a invitar. Los chats,
participantes, notificaciones y señalización de llamadas se almacenan en la base
de datos de Prisma compartida con el bot. En los grupos se puede cambiar la foto
y descripción, agregar participantes después de crearlos y silenciar notificaciones.
Cada persona puede personalizar su nombre, foto y descripción de WhatsApp, silenciar
chats individuales y editar o eliminar sus propios mensajes con clic derecho.
Después de desplegar el cambio, ejecuta `npm run db:sync` para actualizar el esquema
de grupos, perfiles y preferencias. Para recibir
avisos con el navegador cerrado, configura HTTPS y genera claves VAPID:

```bash
npx web-push generate-vapid-keys
```

Guarda las claves como `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` en el entorno del
hosting; configura `VAPID_SUBJECT` con un `mailto:` o URL de contacto real. Cada
usuario debe permitir notificaciones en cada dispositivo. En iPhone, las
notificaciones web requieren una versión compatible de iOS y agregar el sitio a
la pantalla de inicio. Los avisos de mensajes y llamadas también se envían por
mensaje directo de Discord; configura `TOKEN` o `DISCORD_BOT_TOKEN` y cada usuario
debe permitir mensajes directos del servidor. Si Discord no puede entregar un
mensaje directo, la llamada o el mensaje de WhatsApp no se cancelan.

Las llamadas usan WebRTC y un servidor STUN público. Algunas redes corporativas
o móviles bloquean las conexiones directas y necesitan un servidor TURN; sin
TURN, la llamada puede no conectar en esas redes.

## Deep Web · Mercado RP

Google incluye un acceso ficticio a un mercado de roleplay para publicar y
comprar vehículos propios y propiedades asignadas por administración. Cada
entrada sortea el riesgo en el servidor: sin VPN es 70%; VPN Básico cuesta
$250.000 COP y deja 40%; VPN Seguro cuesta $1.250.000 COP y deja 20%; VPN
Blindado cuesta $3.500.000 COP y deja 5%. Cada unidad protege una entrada. Si
ocurre el hackeo ficticio, se retiran el efectivo y el saldo bancario del
personaje activo. Los movimientos se reflejan en la economía SQLite compartida
con el bot.

Administración registra las propiedades desde su panel y las asigna por NUIP;
los ciudadanos solo pueden publicar bienes que tengan en su inventario. Para
incorporar las tablas de este mercado en un entorno de despliegue, respalda
primero la base de datos compartida y ejecuta `npm run db:sync` en ese entorno.
No se debe crear una base de datos separada para el portal o el bot.

## Elecciones, Nequi y Bancolombia

Google incluye una página independiente de elecciones. Los ciudadanos votan con
su sesión de Discord; cada cuenta puede votar una vez por elección. El voto es
secreto por defecto y los resultados se publican al cerrar las urnas. El panel
de creación y cierre requiere el rol `DISCORD_ROLE_ADMIN`.

Nequi usa el número ya asignado a WhatsApp y transfiere entre esos números con
el saldo bancario del personaje en la economía SQLite compartida con el bot.
Bancolombia conserva ese mismo saldo, permite elegir la apariencia de tarjeta
débito o crédito (sin línea de crédito adicional) y reclamar los sueldos. Cada
cobro se habilita 72 horas después del anterior; se acumulan el sueldo base de
Ciudadanos ($19.000.000 COP) y todos los sueldos cuyos roles de Discord estén
asignados a la cuenta. Configura los roles con `DISCORD_ROLE_SALARY_JUDICIAL`,
`DISCORD_ROLE_SALARY_ARMY`, `DISCORD_ROLE_SALARY_POLICE`,
`DISCORD_ROLE_SALARY_FIREFIGHTERS`, `DISCORD_ROLE_SALARY_HEALTH` y
`DISCORD_ROLE_SALARY_SECRETARIAT`. Cada variable admite varios IDs separados
por comas.

Antes de desplegar las elecciones y estas funciones financieras, haz una copia
de seguridad del archivo SQLite compartido y ejecuta `npm run db:sync` en el
entorno de destino. No apuntes estas aplicaciones a una base de datos separada.

## Anuncios de actualizaciones en Discord

El workflow `.github/workflows/discord-updates.yml` publica en el canal
`1571736056531783740` los cambios del bot y del portal que se suban a `main`.
Incluye los mensajes de los commits y los archivos añadidos, modificados o
eliminados; escribe el cuerpo del commit con el detalle funcional para que el
anuncio explique lo incorporado, no solo el nombre técnico de los archivos.

En GitHub, agrega `DISCORD_BOT_TOKEN` en **Settings → Secrets and variables →
Actions → New repository secret**. El bot debe poder ver y enviar mensajes en
ambos canales. En `1581456711166857216` publicará dos avisos separados con el
resumen del último anuncio de `1571736056531783740`: uno al iniciar el reinicio,
antes de desconectarse, y otro cuando el bot vuelva a estar listo. Para leer el
resumen necesita permiso para ver el canal de actualizaciones y leer su
historial. Los avisos incluyen `@here` si el bot tiene permiso para mencionar a
todos. Un cierre forzado no permite enviar el aviso de reinicio.
Para publicar manualmente el resumen de elecciones, Nequi y
Bancolombia de esta actualización, abre **Actions → Anuncios de actualizaciones
→ Run workflow** y usa el título y descripción detallada que vienen
prellenados. El envío local también requiere `TOKEN` o `DISCORD_BOT_TOKEN`; no
guardes el token en el repositorio ni lo compartas en el chat.

## Instalación como aplicación

El portal incluye una PWA instalable desde Chrome en Android y desde Safari en
iPhone. La instalación requiere servir el sitio por HTTPS. En Android se puede
usar el botón de instalación cuando Chrome lo ofrezca o seguir las instrucciones
de Configuración. En iPhone, abre el sitio en Safari, pulsa **Compartir**,
selecciona **Añadir a pantalla de inicio** y confirma. Web Push en iPhone requiere
una versión compatible de iOS, instalar el sitio en la pantalla de inicio y
autorizar las notificaciones.

## Estructura del código

```
src/
  app/            layout (fuentes + fondo de mariposas), page, estilos globales y API
  components/
    ButterflyBackground.tsx   fondo animado (canvas) de mariposas amarillas
    Navigation.tsx            cabecera y barra inferior móvil
    CitizenCard.tsx           credencial (posiciones calibradas sobre la imagen)
    ui.tsx / icons.tsx        campos, avisos, estados vacíos e iconos
    sections/                 Inicio, Ciudadanía, Economía y paneles
  hooks/useCitizen.ts         sesión, registro de cédula y operaciones bancarias
  lib/                        tipos y funciones de formato
```

Para ajustar las mariposas, edita `ButterflyBackground.tsx` (cantidad: `target`,
velocidad: `speed`, tamaño: `scale`). Los colores del sitio están en `tailwind.config.ts`.

## Acceso al portal y páginas institucionales

La página principal y las aplicaciones ciudadanas son públicas. Las operaciones
de usuario requieren iniciar sesión con Discord; los paneles institucionales
requieren, además, el rol correspondiente. Los resultados privados de Google y
las páginas institucionales comprueban esos permisos en el servidor. El bot debe
estar dentro del servidor y tener permiso para consultar sus miembros. Agrega
estas variables (se admiten varios IDs separados por coma):

```env
DISCORD_BOT_TOKEN="token-del-bot"
DISCORD_GUILD_ID="id-del-servidor"
DISCORD_ROLE_PONAL="id-del-rol"
DISCORD_ROLE_MOVILIDAD="id-del-rol"
DISCORD_ROLE_CORTE="id-del-rol"
DISCORD_ROLE_ADMIN="id-del-rol-junta-directiva"
DISCORD_ROLE_FISCALIA="id-del-rol-fiscalia"
DISCORD_ROLE_FISCALIA_MANDO="id-del-rol-alto-mando-fiscalia"
DISCORD_ROLE_JUDICATURA="id-del-rol-judicatura"
DISCORD_ROLE_JUDICATURA_MANDO="id-del-rol-alto-mando-judicatura"
DISCORD_POSTULATIONS_CHANNEL_ID="1571736160982671480"
GROQ_API_KEY="clave-de-groq"
```

Después de actualizar el esquema de la base de datos, sincronízalo con:

```bash
npm run db:sync
```

La página de Rama Judicial separa Fiscalía General y Judicatura. Los controles
de rol institucional siguen aplicándose dentro de esos paneles. La gestión de
personal es un registro interno. La aprobación de una postulación asigna automáticamente el rol
configurado en `DISCORD_ROLE_FISCALIA` o `DISCORD_ROLE_JUDICATURA`; configura un
único ID por variable y asegúrate de que el rol del bot esté por encima de esos
roles en Discord.

Las denuncias ciudadanas están en **Google → Fiscalía**. La aplicación
**Movilidad** reúne las solicitudes de licencia, SOAT y tecnomecánica. Los
formularios de postulación no aparecen en la navegación del portal. Al abrir o
cerrar una convocatoria se publica un mensaje Components V2 en el canal configurado, con
el logo institucional y un botón al formulario. Los formularios son
`/postulaciones/fiscalia` y `/postulaciones/judicatura`. Por ahora, al enviar
una postulación, esta solo queda guardada para revisión en el panel de altos
mandos; no se publica un mensaje individual en Discord. Configura
`NEXTAUTH_URL` con la URL pública del portal para que los botones funcionen.
El bot necesita permiso para enviar mensajes en el canal.

Para editar preguntas, entra al panel Rama Judicial con el rol de alto mando,
abre **Altos mandos · Fiscalía** o **Altos mandos · Judicatura** y usa
**Gestión de postulaciones**. Cierra la convocatoria antes de crear, editar o
eliminar preguntas. Las preguntas cerradas aceptan opciones con puntaje por
línea (`opción | puntos`); las abiertas usan una pauta editable y requieren
`GROQ_API_KEY` para que la IA sugiera puntaje y revisión. La IA no aprueba
postulantes: los altos mandos deciden desde ese panel.

Las páginas independientes son `/instituciones/ponal`,
`/instituciones/movilidad`, `/instituciones/rama-judicial` y
`/instituciones/administracion`. Se accede desde **Google** en el portal. Cada
ruta institucional valida la sesión de Discord y el rol requerido; las API
también vuelven a comprobar los permisos en cada operación.

## Bot y portal en Bot-Hosting.net

El bot y el portal usan el mismo archivo persistente `bot/data/bot.db` (SQLite).
Las cédulas, los saldos y las multas del personaje principal se sincronizan entre
ambos. Las multas antiguas se enlazan al iniciar; las creadas, pagadas o anuladas
desde cualquiera de los dos lados actualizan el otro. Las multas del segundo
personaje se mantienen separadas porque el portal tiene un solo expediente por
cuenta de Discord. El despliegue combinado requiere Node.js **22.13 o posterior**
y almacenamiento persistente.

Los ajustes de efectivo y banco desde Administración también se escriben en la
economía del bot. Las sanciones aplicadas desde ese panel se guardan en el mismo
historial `sanciones` del comando `/sancion`, siguen sus niveles progresivos y
aplican el timeout de Discord. Mientras estén vigentes, bloquean operaciones y
paneles del portal; cada usuario puede consultar su historial y Administración
puede consultar el de cualquier ciudadano.

La sección **Ciudadanía** contiene Cédula, Antecedentes y Trámites. En Trámites,
el ciudadano puede presentar un examen básico de conducción para la categoría
B1 (10 preguntas; mínimo 8 correctas). Las solicitudes aprobadas por el panel
de Movilidad crean la licencia vigente; los rechazos requieren un motivo y
permiten volver a solicitar. Al iniciar, `npm start` sincroniza el esquema
Prisma con la base existente; conserva el archivo SQLite para mantener los
datos actuales.

El SOAT y la tecnomecánica tienen una vigencia de 15 días. Cuando falten 24
horas para vencer, el bot genera una factura y envía el aviso por mensaje
privado; la factura también aparece en **Economía → Facturas** y puede pagarse
desde ahí. El arranque combinado ejecuta `prisma db push` antes de iniciar el
bot y el portal para que la tabla de facturas esté disponible.

1. Despliega este repositorio como una aplicación **Node.js** con Node.js 22.13
   o posterior. Instala las dependencias (`npm install`) y construye el portal
   (`npm run build`) antes de iniciar. Usa `npm start` como comando de inicio.
   Prisma CLI es una dependencia de producción porque el arranque sincroniza el
   esquema de la base de datos. Si actualizas desde un ZIP anterior, vuelve a
   instalar las dependencias en el panel para que se aplique este cambio.
   `package.json` autoriza los scripts de instalación necesarios de Prisma,
   `better-sqlite3` y `esbuild`; no uses `--ignore-scripts` al instalar.
   El portal escucha en `0.0.0.0` usando el puerto `SERVER_PORT` que proporciona
   el hosting (usa `PORT` como alternativa y `3000` para ejecución local).
   El script inicia Next.js y el bot en el mismo servicio. Detén el despliegue
   anterior del bot antes de arrancar este, para evitar dos procesos conectados
   con el mismo token.
2. Configura las variables de `.env.example` en el panel. `TOKEN` debe contener
   el token válido que usa el bot; la web prioriza esa misma variable. Si también
   defines `DISCORD_BOT_TOKEN`, debe ser idéntico. `GUILD_ID` debe ser el ID del
   servidor; si también defines `DISCORD_GUILD_ID`, usa el mismo ID. Configura
   los IDs de rol `DISCORD_ROLE_*` que correspondan. Actualiza `NEXTAUTH_URL` y
   el callback OAuth de Discord al dominio HTTPS del portal.
3. Usa `DATABASE_URL=file:./bot/data/bot.db`. Conserva este archivo y el disco
   entre reinicios y despliegues. El archivo de base de datos no se incluye en
   Git para proteger los datos del servidor. El ZIP de despliegue preparado
   incluye la copia compartida `bot/data/bot.db`.
4. Si el hosting ya tiene una base activa, conserva esa base y no la reemplaces
   con la copia del ZIP sin guardar antes una copia de seguridad.
5. Si el portal ya tenía datos en PostgreSQL, conserva su URL original como
   `SOURCE_DATABASE_URL`, ejecuta `npm run db:sync` y luego
   `npm run db:migrate:postgres`. La importación es aditiva (`INSERT OR IGNORE`):
   no sobrescribe filas existentes en la base compartida. Retira
   `SOURCE_DATABASE_URL` del panel al terminar.

El comando de inicio ejecuta `prisma db push` antes de levantar los dos procesos.
No se deben desplegar el bot y el portal como dos servicios aislados si usan el
archivo SQLite: deben compartir el mismo volumen persistente.
