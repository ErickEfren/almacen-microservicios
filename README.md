# Almacén con microservicios

El almacén de una tienda dividido en servicios pequeños, cada uno con una sola responsabilidad, sus propios datos y su propio proceso. Se comunican solo por HTTP con JSON. Un gateway es la única puerta de entrada y sirve un front web que habla con los servicios reales.

```mermaid
flowchart LR
  navegador[Front web] --> gateway[Gateway :8080]
  gateway --> catalogo[Catálogo :8081]
  gateway --> inventario[Inventario :8082]
  gateway --> pedidos[Pedidos :8083]
  pedidos --> catalogo
  pedidos --> inventario
  pedidos --> pagos[Pagos :8084]
```

| Servicio | Puerto | Responsabilidad | Datos que guarda |
|---|---|---|---|
| Gateway | 8080 | Única entrada para el navegador. Sirve el front, reparte las peticiones y junta catálogo con inventario. | Ninguno |
| Catálogo | 8081 | Qué productos existen y su precio. | Productos |
| Inventario | 8082 | Cuántas unidades hay. Reserva, libera y confirma mercancía. | Existencias y reservas |
| Pedidos | 8083 | Coordina cada compra entre los demás servicios. | Pedidos y su historial de pasos |
| Pagos | 8084 | Aprueba o rechaza el cobro (límite de 100 MXN por compra). | Pagos |

## Cómo correrlo

Requisito: Node.js 18 o más reciente. No hay dependencias externas.

```bash
npm start
```

Levanta los cinco servicios. Abre **http://127.0.0.1:8080** en el navegador. En PowerShell, si aparece el error de "ejecución de scripts deshabilitada", usa `npm.cmd start`.

También se puede levantar cada servicio por separado, en su propia terminal, para apagar uno y ver cómo responde el resto:

```bash
npm run start:catalogo
npm run start:inventario
npm run start:pagos
npm run start:pedidos
npm run start:gateway
```

### Con Docker

Todo en un contenedor, igual que en la nube:

```bash
docker build -t almacen-microservicios .
docker run -p 8080:8080 almacen-microservicios
```

Cada servicio en su propio contenedor:

```bash
docker compose up --build
```

Con `npm start` o con la imagen de Docker, los servicios internos usan los puertos 18081 a 18084 y solo el gateway queda expuesto en `PORT`. Así no chocan con el puerto que asigna la nube.

Las direcciones entre servicios se pueden cambiar con las variables `CATALOGO_URL`, `INVENTARIO_URL`, `PEDIDOS_URL` y `PAGOS_URL`, el puerto con `PORT` y la interfaz con `HOST`, por ejemplo para desplegarlos en servidores distintos.

## Cómo se hace una compra

El servicio de pedidos sigue estos pasos y, si alguno falla, deshace los anteriores en lugar de bloquear a todos (patrón saga):

1. Pregunta al catálogo si el producto existe y su precio.
2. Pide al inventario que reserve las unidades.
3. Pide a pagos que cobre.
4. Si el cobro se aprueba, confirma la reserva. Si se rechaza o pagos no está disponible, libera la reserva.

| Estado del pedido | Código | Cuándo pasa |
|---|---|---|
| `CONFIRMADO` | 201 | Hubo stock y el pago se aprobó. |
| `RECHAZADO_SIN_STOCK` | 409 | No había unidades suficientes. |
| `PAGO_RECHAZADO` | 402 | El cobro se rechazó; la reserva se liberó. |
| `FALLIDO` | 503 | Inventario o pagos no estaban disponibles; si había reserva, se liberó. |
| `PENDIENTE` | 202 | Pagos no respondió a tiempo y no se sabe si cobró; la reserva se mantiene. |

Cada petición lleva una cabecera `x-request-id` que se pasa de servicio en servicio, así que en la consola se puede seguir una compra completa por todos los servicios. `POST /api/pedidos` acepta `Idempotency-Key` para reintentar sin duplicar el pedido.

## API del gateway

| Método y ruta | Qué hace |
|---|---|
| `GET /` | Front web. |
| `GET /salud` | Estado del gateway, para los chequeos de salud de la nube. |
| `GET /api/salud` | Estado de cada servicio. |
| `GET /api/productos` | Catálogo con existencias (si inventario no responde, llega sin existencias). |
| `POST /api/pedidos` | Crea un pedido: `{"producto":"peras","cantidad":2,"cliente":"Ana"}`. |
| `GET /api/pedidos` | Últimos pedidos. |
| `GET /api/pedidos/{id}` | Un pedido con sus pasos. |

```bash
curl -X POST http://127.0.0.1:8080/api/pedidos -H "Content-Type: application/json" -d "{\"producto\":\"peras\",\"cantidad\":2,\"cliente\":\"Ana\"}"
```

## Estructura

| Ruta | Contenido |
|---|---|
| `microservicios/iniciar.js` | Levanta los cinco servicios con un solo comando y reinicia el que se caiga. |
| `microservicios/config.js` | Puertos y direcciones de cada servicio. |
| `microservicios/lib/http.js` | Base común: servidor HTTP, rutas, errores y llamadas entre servicios con tiempo de espera. |
| `microservicios/<servicio>/index.js` | Cada servicio. |
| `microservicios/gateway/public/` | El front web. |
| `src/` | Semáforo e inventario que usa el servicio de inventario. |
| `Dockerfile` | Imagen con los cinco servicios en un contenedor; el gateway escucha en `PORT`. |
| `docker-compose.yml` | Cada servicio en su propio contenedor. |

## Despliegue en la nube

La app lee el puerto de la variable `PORT` y escucha en `0.0.0.0`, que es lo que piden las tres nubes. Todo se guarda en memoria, así que en cada nube debe correr **una sola instancia**. Si hubiera dos, cada una tendría su propio inventario.

### Google Cloud: Cloud Run

En la consola de Google Cloud abre Cloud Shell (el icono `>_` de arriba) y corre:

```bash
git clone https://github.com/ErickEfren/almacen-microservicios
cd almacen-microservicios
gcloud run deploy almacen-microservicios --source . --region us-central1 --allow-unauthenticated --max-instances 1
```

Si pregunta si habilita APIs o crea el repositorio de Artifact Registry, responde `y`. Cloud Run construye la imagen con el `Dockerfile` y al final imprime la dirección `https://almacen-microservicios-....run.app`.

### Azure: App Service

En el portal de Azure abre Cloud Shell (Bash) y corre:

```bash
git clone https://github.com/ErickEfren/almacen-microservicios
cd almacen-microservicios
az webapp up --name almacen-microservicios-rbee --runtime "NODE:24-lts" --sku F1 --location centralus
```

App Service ejecuta `npm start`, le pasa el puerto en `PORT` y publica la app en `https://almacen-microservicios-rbee.azurewebsites.net`. El nombre tiene que ser único en todo Azure: si ya existe, cámbiale el sufijo. El plan F1 es gratuito y corre una sola instancia.

También se puede hacer desde el portal: **Crear un recurso → Aplicación web**, con Publicar: Código, Pila: Node 24 LTS, Sistema operativo: Linux y Plan: Gratis F1. Luego, en **Centro de implementación**, conectas GitHub y eliges este repositorio y la rama `main`.

### AWS

App Runner ya no acepta cuentas nuevas desde el 30 de abril de 2026. Quedan estas dos opciones.

**Opción A: ECS Express Mode (con HTTPS).** En la consola de AWS abre CloudShell y sube la imagen a ECR:

```bash
git clone https://github.com/ErickEfren/almacen-microservicios
cd almacen-microservicios
REGION=us-east-1
CUENTA=$(aws sts get-caller-identity --query Account --output text)
IMAGEN=$CUENTA.dkr.ecr.$REGION.amazonaws.com/almacen-microservicios:latest
aws ecr create-repository --repository-name almacen-microservicios --region $REGION
aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $CUENTA.dkr.ecr.$REGION.amazonaws.com
docker build -t $IMAGEN .
docker push $IMAGEN
echo $IMAGEN
```

Después ve a **Amazon ECS → Express mode → Create** y configura así:

- **Image URI:** la que imprimió el último comando.
- **Roles:** deja que la consola cree el *task execution role* y el *infrastructure role*.
- **Container port:** `8080`.
- **Health check path:** `/salud`.
- **Tareas:** mínimo 1 y máximo 1.

Al terminar, la consola muestra una dirección `https://....ecs.us-east-1.on.aws/`. El balanceador y Fargate cobran por hora, así que borra el servicio cuando ya no lo uses.

**Opción B: Elastic Beanstalk (sin Docker).** Crea un ZIP del proyecto con `git archive -o app.zip HEAD`. En **Elastic Beanstalk → Create application**, elige la plataforma **Node.js**, sube el ZIP y en *Presets* elige **Single instance**. Beanstalk ejecuta `npm start` y le pasa el puerto en `PORT`.

En esta opción la página queda en `http://`, sin HTTPS.


## Limitaciones

Cada servicio guarda sus datos en memoria, así que al reiniciarse vuelve a su estado inicial. Los pedidos en estado `PENDIENTE` no se revisan solos. No hay autenticación.
