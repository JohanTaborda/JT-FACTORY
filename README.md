# JT Factory · Oficina Factory

Oficina virtual de JT Factory, una fábrica de software, vista en 3D con cámara isométrica. No es un juego ni una simulación: muestra el trabajo de la fábrica (corridas de los carriles, pull requests, errores de Sentry, hallazgos y uso del plan). Johan es el Gerente General; los coordinadores y especialistas son personajes con IA, y los empleados se mueven entre áreas según el trabajo.

La especificación completa está en [`docs/oficina-factory.md`](docs/oficina-factory.md).

## Estado

- **Etapa A (diseño):** terminada. Escena, figuras, animaciones e interfaz, solo frontend, con datos de ejemplo que imitan datos reales.
- **Etapa B (servicio):** pendiente. Servidor, motor de la oficina, IA y agentes.

## Requisitos

- Node.js LTS
- pnpm (se activa con Corepack)

## Instalar

```bash
corepack enable
pnpm install
```

## Ejecutar la Etapa A

```bash
pnpm --filter web dev
```

Abre http://localhost:5173. No hace falta servidor ni tokens: los datos salen de `apps/web/src/mock/`.

Otros comandos:

```bash
pnpm -r typecheck        # revisa los tipos de todo el monorepo
pnpm --filter web build  # compila el frontend en apps/web/dist
```

## Estructura

```
apps/web/          frontend (Vite, React, React Three Fiber, Zustand, Tailwind, shadcn/ui)
packages/shared/   tipos compartidos con el futuro servidor
data/              plano, muebles, carriles, alertas, costos y sugerencias (JSON)
docs/              documento de implementación
imagen/            imágenes de referencia del estilo visual
```

Los tokens de la Etapa B van solo en `apps/server/.env`, que no se sube al repositorio.
