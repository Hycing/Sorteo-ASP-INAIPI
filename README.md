# Rifa Día de las Madres — INAIPI

Aplicación web local para sortear premios del Día de las Madres entre los servidores públicos del INAIPI, organizada por regiones.

## Características

- **100% local**: corre en el navegador sin necesidad de internet ni servidor
- **Datos en IndexedDB**: persiste en el navegador (no se pierden al cerrar)
- **Sorteo animado tipo bombo** por región
- **Panel admin** protegido con contraseña para:
  - Cargar participantes desde CSV
  - Configurar premios (nombre, cantidad, imagen) por región
  - Ver y exportar ganadores
  - Resetear sorteos
  - Backup/restore de toda la información
- **Una persona solo gana una vez** por región (se excluye automáticamente)

## Cómo usar

### 1. Iniciar la app — RECOMENDADO

**Doble clic en `INICIAR RIFA.bat`** (en la carpeta principal).

Esto:
- Lanza un mini servidor local en `http://localhost:8080/`
- Abre el navegador automáticamente en la app
- Mantiene una ventana negra (consola) abierta — **no la cierres mientras uses la app**
- Para cerrar todo al terminar: cierra esa ventana negra

> **Por qué no abrir `index.html` directamente**: Chrome y otros navegadores **aíslan el almacenamiento (IndexedDB) entre archivos `file://`**, lo que rompe la comunicación entre `index.html` y `admin.html`. Si abres con doble clic, los premios que cargas en admin **no se ven en la pantalla de sorteo**. Por eso usamos el servidor local.

### 1b. Alternativa (no recomendada)

Si por alguna razón no puedes ejecutar el `.bat`, puedes abrir directamente `index.html` en **Firefox**, que sí comparte IndexedDB entre archivos locales. **NO usar Chrome/Edge sin servidor.**

> **Importante**: usa siempre el mismo navegador y perfil. Los datos se guardan en el almacenamiento local del navegador.

### 2. Configurar el logo (opcional, una sola vez)

Coloca el archivo del logo de la asociación en `assets/img/logo.png`, **o** súbelo desde el panel admin → Configuración → Logo.

### 3. Entrar al panel admin

- Botón **⚙️ Panel Admin** en la esquina superior derecha
- Contraseña inicial: **`admin1234`**
- Cámbiala inmediatamente desde Configuración → Cambiar contraseña

### 4. Cargar los participantes

Tu archivo CSV debe tener estas columnas (el orden no importa, los nombres se detectan):

```
Cedula,Nombre,Region,IddelCentro,NombredelCentro
001-1234567-8,María Pérez,Sur,C001,Centro Familia Feliz
...
```

**Regiones aceptadas**: Sur · Norte Oriental · Norte Occidental · Este · Metropolitana · Sede
(se aceptan variantes con/sin acentos, mayúsculas, etc.)

> Si tienes los datos en Excel: ábrelo y guárdalo como **CSV (delimitado por comas)** o **CSV UTF-8**.

### 5. Configurar premios

Panel admin → **Premios** → selecciona región → **+ Nuevo premio**

Para cada premio: nombre, cantidad de unidades, imagen opcional, y orden (los de menor número se sortean primero).

### 6. ¡Sortear!

Vuelve al sorteo (link en el header), haz clic en **Iniciar sorteo** de la región deseada. Cada premio se sortea en secuencia con animación de bombo.

## Estructura de archivos

```
Rifa dia de las madres/
├── index.html          ← Pantalla principal de sorteo
├── admin.html          ← Panel administrador
├── README.md
└── assets/
    ├── styles.css
    ├── img/
    │   └── logo.png    ← Coloca aquí el logo (o súbelo desde admin)
    └── js/
        ├── db.js       ← Capa IndexedDB
        ├── utils.js    ← Parser CSV, helpers
        ├── raffle.js   ← Lógica del sorteo
        └── admin.js    ← Panel admin
```

## Backup recomendado

Antes del evento real:
1. Panel admin → Configuración → **Exportar backup completo** (genera un JSON)
2. Guárdalo en otro lugar (USB, correo, etc.)
3. Si algo falla, puedes restaurarlo en cualquier navegador con **Importar backup**

## Notas técnicas

- **Privacidad**: los datos NUNCA salen de tu navegador. No hay servidor, no hay conexión externa.
- **Contraseña admin**: el hash SHA-256 se guarda local. NO es seguridad real (cualquiera con acceso al navegador puede borrar el storage). Sirve para evitar acceso casual.
- **Para presentar en proyector**: abre `index.html` en pantalla completa (F11). El sorteo se ve mejor con el modal grande.
- **Si abres en otra computadora**: tendrás que cargar los datos de nuevo, o importar el backup JSON.
