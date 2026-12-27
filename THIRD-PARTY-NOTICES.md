# Third-party notices

## Data

- **Exercise data by [RepDB](https://repdb.co)** (free tier). Used in the app with this attribution; the dataset is downloaded at build time and is not redistributed in this repository.
- **[free-exercise-db](https://github.com/yuhonas/free-exercise-db)**, Unlicense (public domain).
- **Food data from [Open Food Facts](https://world.openfoodfacts.org)**, Open Database License (ODbL). Product images under their own Creative Commons licences.
- **Basic foods** (eggs, rice, fruit, meat without a barcode) from [USDA FoodData Central](https://fdc.nal.usda.gov), SR Legacy, public domain, with their vitamins and minerals. Built by `scripts/build-basic-foods.py`.
- **Branded products and extra foods** searched live from the [USDA FoodData Central API](https://fdc.nal.usda.gov/api-guide) (Branded, Foundation and FNDDS data), public domain (CC0). Used when Open Food Facts has no match.
- **Supplement labels** from the [NIH Dietary Supplement Label Database](https://dsld.od.nih.gov) (Office of Dietary Supplements), US government work, public domain. Looked up on request.
- Daily values for micronutrients: US FDA reference values for adults.

## Audio

Built-in voice cues, all CC0 (public domain), from Freesound:

- "Let's go - Man voice" by duducsepel (sounds 761798, 761799)
- "Lets go" and "Whoot" by Sadiquecat (sounds 802526, 802537)
- "Let's Go (male)" and "Ready Set Go! (male)" by dastudiospr (sounds 529817, 529843)
- "\"To War!\" Assault Drill Sergeant Shout" by qubodup (sound 161967)

Timer beeps are synthesised by `scripts/make-sounds.mjs`. Yond's voice in cardio is made with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0) through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT), and given its metal by `scripts/voice/dsp.py`; the model itself is not part of the app. What he never recorded is spoken by the iPhone's built-in voice.

The optional coach voice packs are not part of this repository or the app package. The app downloads them onto the user's own device on request, for personal use, from public soundboards (myinstants.com, Voicemod Tuna).

## Pictures

The weights and the athlete on the workout card were made for Beyond in [Blender](https://www.blender.org). The athlete is posed and dressed from the "Human Base Meshes" by Blender Studio (CC0), lit with studio panoramas from [Poly Haven](https://polyhaven.com) (CC0).

## Libraries

- [Open-Muscle-Map](https://github.com/PerspicaciousGuy/Open-Muscle-Map), MIT, for the muscles of the flat body: `src/data/muscle-map/LICENSE`
- [Chakra Petch](https://github.com/cadsondemak/Chakra-Petch) (the titles' typeface), SIL Open Font License 1.1: `assets/fonts/ChakraPetch-OFL.txt`
- Expo, React Native, Reanimated, Gesture Handler, react-native-svg, Zustand: MIT
