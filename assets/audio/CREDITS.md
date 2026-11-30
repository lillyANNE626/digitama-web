# Audio: créditos y licencias

Los efectos y el ambiente que vienen en el repositorio son CC0 (dominio público). La música de
fondo no viene en el repositorio: ver [bgm/README.md](bgm/README.md).

La versión web publicada con `npm run build:web:bgm` incluye *File City (Day)* y *File City (Night)*
del OST de Digimon World (© Bandai Namco), sin licencia de redistribución, por decisión de quien la
publica.

## Efectos (`sfx/`)

| Archivo | Evento | Autor | Origen | Licencia |
|---|---|---|---|---|
| `select_003.ogg` | Elegir mascota (click, cambiar a quién sigue la cámara) | Kenney | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | CC0 1.0 |
| `confirmation_001.ogg` | Alimentar | Kenney | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | CC0 1.0 |
| `glass_001.ogg` | Acariciar | Kenney | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | CC0 1.0 |
| `drop_002.ogg` | Limpiar | Kenney | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | CC0 1.0 |
| `threeTone1.ogg` | Jugar | Kenney | [Digital Audio](https://kenney.nl/assets/digital-audio) | CC0 1.0 |
| `twoTone1.ogg` | Encuentro social completado | Kenney | [Digital Audio](https://kenney.nl/assets/digital-audio) | CC0 1.0 |
| `powerUp1.ogg` | Evolución | Kenney | [Digital Audio](https://kenney.nl/assets/digital-audio) | CC0 1.0 |

### Actividades de la granja (v1.7.1)

| Archivo | Evento | Autor | Origen | Licencia |
|---|---|---|---|---|
| `water_splash.ogg` | Chapuzón en el lago (contacto con el agua) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (ruido filtrado y senos, sin muestras externas) | CC0 1.0 |
| `ball_bounce.ogg` | Rebote de la pelota al detenerse en la pradera | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` | CC0 1.0 |
| `foliage_rustle.ogg` | Roce del pasto (pastizal, flores) y de las hojas (árbol) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` | CC0 1.0 |
| `mat_settle.ogg` | Acomodarse en la manta de descanso (v1.8) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` | CC0 1.0 |

Para regenerarlos: `python -I tools/audio/make-sfx.py assets/audio/sfx` (necesita numpy y ffmpeg;
semilla fija, sale siempre igual).

Los archivos de Kenney son los originales de cada paquete, sin modificar; el volumen de cada uno se ajusta en
`renderer/audio/audioManager.js` (`SFX[...].gain`). Las licencias de los paquetes están junto a los
archivos (`sfx/LICENSE-kenney-*.txt`).

## Ambiente (`ambient/`)

| Archivo | Uso | Autor | Origen | Licencia |
|---|---|---|---|---|
| `waterfall.ogg` | Loop de las cascadas (8 s) | Proyecto DigitaMagochi | Generado con `tools/audio/make-waterfall.py` (ruido rosa filtrado, sin muestras externas) | CC0 1.0 |

Para regenerarlo: `python -I tools/audio/make-waterfall.py assets/audio/ambient/waterfall.ogg`
(necesita numpy y ffmpeg).
