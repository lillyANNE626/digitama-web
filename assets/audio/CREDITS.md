# Audio: créditos y licencias

Todo el audio que viene en el repositorio es CC0 (dominio público): efectos, ambiente y música de
fondo. Se puede redistribuir, y la versión web lo incluye.

## Música de fondo (`bgm/`)

| Archivo | Cuándo suena | Pista | Autor | Origen | Licencia |
|---|---|---|---|---|---|
| `hometown.mp3` | De día | *Hometown* | Juhani Junkala | [JRPG Pack 2 Towns](https://opengameart.org/content/jrpg-pack-2-towns) ([archive.org](https://archive.org/details/JuhaniJunkala-JRPGpack2Town)) | CC0 1.0 |
| `where-time-stands-still.mp3` | De noche | *Where Time Stands Still* | Juhani Junkala | [JRPG Pack 2 Towns](https://opengameart.org/content/jrpg-pack-2-towns) ([archive.org](https://archive.org/details/JuhaniJunkala-JRPGpack2Town)) | CC0 1.0 |

Son los MP3 originales del paquete (`Town1 - Home Town.mp3` y `Town2 - Where Time Stands Still.mp3`),
sin modificar, sólo renombrados. CC0 no exige atribución; se la damos igual.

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
| `ground_land.ogg` | Aterrizaje suave sobre tierra (v1.11) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`python -I tools/audio/make-sfx.py assets/audio/sfx ground_land.ogg`) | CC0 1.0 |
| `discover.ogg` | Descubrir un juguete: la anomalía se reconstruye (v1.16) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… discover.ogg`) | CC0 1.0 |
| `toy_store.ogg` | Guardar un juguete en la canasta (v1.16) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… toy_store.ogg`) | CC0 1.0 |
| `toy_retrieve.ogg` | Sacar un juguete de la canasta (v1.16) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… toy_retrieve.ogg`) | CC0 1.0 |
| `terminal.ogg` | Se materializa una terminal digital (v1.17) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… terminal.ogg`) | CC0 1.0 |
| `travel.ogg` | Viajar a un destino o volver a casa (v1.17) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… travel.ogg`) | CC0 1.0 |
| `duck_squeak.ogg` | Pato de goma del bosque (v1.18) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… duck_squeak.ogg`) | CC0 1.0 |
| `bubble_pop.ogg` | Burbuja que revienta (máquina de burbujas, v1.18) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… bubble_pop.ogg`) | CC0 1.0 |
| `xylophone_1.ogg` … `xylophone_4.ogg` | Las cuatro barras del xilófono (do, re, mi, sol; v1.18) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… xylophone_1.ogg`, etc.) | CC0 1.0 |
| `wind_chimes.ogg` | Campanitas de viento con una ráfaga (v1.18) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… wind_chimes.ogg`) | CC0 1.0 |
| `monument_chord.ogg` | El monumento de datos despierta (v1.18) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… monument_chord.ogg`) | CC0 1.0 |
| `boat_water.ogg` | Agua contra el casco del bote (v1.18) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… boat_water.ogg`) | CC0 1.0 |
| `wood_creak.ogg` | Crujido de madera al subir al bote (v1.18) | Proyecto DigitaMagochi | Generado con `tools/audio/make-sfx.py` (`… wood_creak.ogg`) | CC0 1.0 |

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
