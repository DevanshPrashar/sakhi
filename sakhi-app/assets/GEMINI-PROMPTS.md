# Gemini prompts for Sakhi's pictures

Use these with Gemini (image generation). Tips for a set that looks like one family:

1. **Start a fresh chat per set** (meals in one chat, kitchen in another) and first paste the **style prompt** for that set, then one item prompt per message. Say "same style as before" from the second item on.
2. **Attach a reference**: for meals, the khichdi photo from the mockup; for kitchen items, the rice / moong dal / curd tiles. Gemini keeps a look much better with a picture than with words.
3. **Sizes:** Gemini does not give exact pixels or a transparent background. Afterwards:
   - meals: crop to 5:3 and resize to **1200 × 720**, save as JPG under 200 KB, named `<id>.jpg`;
   - kitchen: resize to **256 × 256**, remove the white background (remove.bg, Photoshop or Canva), save as PNG named `<id>.png`.
4. Check every photo matches its dish (a "sambar rice" that shows biryani will confuse a mother). Regenerate anything with text, hands or the wrong food.
5. Drop the files in `sakhi-app/assets/meals/` and `sakhi-app/assets/kitchen/`, then tell Claude: it adds them to `src/art.ts`.

## Welcome illustration (Login's welcome screen)

File: `sakhi-app/assets/welcome-mother.png`, about 780 × 780, transparent background.

```
A warm, soft 3D-style illustration of a modern young South Asian mother in cozy pastel pink cotton loungewear, natural messy bun, no heavy jewellery, eyes closed with a gentle smile, cradling her sleeping newborn wrapped in a cream blanket. Neither overly traditional nor overly Western: relatable and everyday. Soft warm light, matte painterly 3D render, gentle rose and cream palette, calm and tender mood. Full upper body, centred, no background (pure white), no text. Square 1:1.
```

## Meal photos (92)

**Style prompt (paste first):**

```
You will make a set of 92 matching food photos for a postpartum care app for Indian mothers. Every photo: top-down overhead, home-style Indian food in a real home portion, plain off-white ceramic or simple steel dishes on a beige linen cloth, soft natural daylight from the left, warm cream and terracotta tones, gentle shadows, no text, no logos, no hands, no people, landscape 5:3. Keep this exact look for every photo I ask for.
```

### On waking

**`soaked_nuts.jpg`**: Soaked nuts & warm water

```
Top-down overhead food photograph of Soaked nuts & warm water: A handful of soaked almonds or peanuts, and a glass of warm water. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`milk_dates.jpg`**: Milk & dates

```
Top-down overhead food photograph of Milk & dates: A glass of milk with 2–3 dates. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`chana_water.jpg`**: Roasted chana & warm water

```
Top-down overhead food photograph of Roasted chana & warm water: A handful of roasted chana, and a glass of warm water. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`methi_almonds.jpg`**: Methi water & almonds

```
Top-down overhead food photograph of Methi water & almonds: A glass of warm methi (fenugreek) water and 4–5 soaked almonds. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`ragi_malt.jpg`**: Ragi malt

```
Top-down overhead food photograph of Ragi malt: A glass of ragi malt made with milk (no added sugar). Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`fruit_walnuts.jpg`**: Fruit & walnuts

```
Top-down overhead food photograph of Fruit & walnuts: A fruit (apple, guava or pear) and 2 walnuts. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`sattu_drink.jpg`**: Sattu drink

```
Top-down overhead food photograph of Sattu drink: A glass of sattu drink (sattu in water with lemon and a pinch of salt). Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`dry_fruit_mix.jpg`**: Almonds, walnuts & raisins

```
Top-down overhead food photograph of Almonds, walnuts & raisins: 4 almonds, 2 walnuts and a few raisins. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`egg_early.jpg`**: Boiled egg & warm water

```
Top-down overhead food photograph of Boiled egg & warm water: 1 boiled egg and a glass of warm water. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

### Breakfast

**`roti_dal.jpg`**: Roti & dal

```
Top-down overhead food photograph of Roti & dal: 2 rotis (wheat or ragi) with 1 katori dal or chana. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`poha.jpg`**: Vegetable poha

```
Top-down overhead food photograph of Vegetable poha: 1 plate vegetable poha with peanuts, and a glass of milk. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`chilla.jpg`**: Besan or moong chilla

```
Top-down overhead food photograph of Besan or moong chilla: 2 besan or moong chillas with 1 katori curd. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`dalia.jpg`**: Milk dalia

```
Top-down overhead food photograph of Milk dalia: 1 bowl dalia cooked in milk with a few nuts (no added sugar). Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`idli.jpg`**: Idli & sambar

```
Top-down overhead food photograph of Idli & sambar: 3 idlis with 1 katori sambar. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`eggs_roti.jpg`**: Eggs, roti & fruit

```
Top-down overhead food photograph of Eggs, roti & fruit: 2 boiled eggs with 2 rotis, and a fruit. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`paratha_curd.jpg`**: Stuffed paratha & curd

```
Top-down overhead food photograph of Stuffed paratha & curd: 2 stuffed parathas (aloo, gobhi or paneer) with a little ghee, and 1 katori curd. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`upma.jpg`**: Vegetable upma

```
Top-down overhead food photograph of Vegetable upma: 1 plate vegetable upma with a few peanuts. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`sattu_paratha.jpg`**: Sattu paratha

```
Top-down overhead food photograph of Sattu paratha: 2 sattu parathas with curd or green chutney. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`ragi_roti.jpg`**: Ragi roti & dal

```
Top-down overhead food photograph of Ragi roti & dal: 2 ragi or bajra rotis with 1 katori dal. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`dosa_sambar.jpg`**: Dosa & sambar

```
Top-down overhead food photograph of Dosa & sambar: 2 dosas or uttapams with sambar and chutney. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`pongal.jpg`**: Pongal

```
Top-down overhead food photograph of Pongal: 1 bowl pongal (rice and moong dal) with sambar. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`paneer_sandwich.jpg`**: Paneer sandwich & milk

```
Top-down overhead food photograph of Paneer sandwich & milk: 2 slices of brown bread with paneer and vegetables, and a glass of milk. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`oats_milk.jpg`**: Oats in milk with fruit

```
Top-down overhead food photograph of Oats in milk with fruit: 1 bowl oats cooked in milk with a chopped fruit (no added sugar). Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`egg_bread.jpg`**: Vegetable omelette

```
Top-down overhead food photograph of Vegetable omelette: A 2-egg vegetable omelette with 2 slices of bread or a roti. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`ragi_dosa.jpg`**: Ragi dosa

```
Top-down overhead food photograph of Ragi dosa: 2 ragi dosas with sambar and chutney. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`palak_chilla.jpg`**: Palak moong chilla

```
Top-down overhead food photograph of Palak moong chilla: 2 moong dal chillas with palak, and green chutney. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

### Mid-morning

**`fruit_chana.jpg`**: Fruit & roasted chana

```
Top-down overhead food photograph of Fruit & roasted chana: A fruit (guava, orange, papaya or banana) and a handful of roasted chana. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`curd_fruit.jpg`**: Curd & fruit

```
Top-down overhead food photograph of Curd & fruit: 1 katori curd with a fruit. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`sprouts.jpg`**: Sprouts chaat

```
Top-down overhead food photograph of Sprouts chaat: 1 katori sprouts chaat with lemon. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`egg_fruit.jpg`**: Egg & fruit

```
Top-down overhead food photograph of Egg & fruit: 1 boiled egg and a fruit. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`chaas_peanuts.jpg`**: Chaas & peanuts

```
Top-down overhead food photograph of Chaas & peanuts: A glass of buttermilk (chaas) and a handful of peanuts. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`guava_almonds.jpg`**: Guava & almonds

```
Top-down overhead food photograph of Guava & almonds: A guava or an orange, and 4–5 almonds. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`coconut_banana.jpg`**: Coconut water & banana

```
Top-down overhead food photograph of Coconut water & banana: A glass of coconut water and a banana. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`makhana_fruit.jpg`**: Makhana & fruit

```
Top-down overhead food photograph of Makhana & fruit: 1 katori roasted makhana and a fruit. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`beet_salad.jpg`**: Carrot & beetroot salad

```
Top-down overhead food photograph of Carrot & beetroot salad: 1 katori carrot, beetroot and cucumber salad with lemon. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`paneer_fruit.jpg`**: Paneer & fruit

```
Top-down overhead food photograph of Paneer & fruit: A few cubes of paneer and a fruit. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`kala_chana_chaat.jpg`**: Kala chana chaat

```
Top-down overhead food photograph of Kala chana chaat: 1 katori boiled kala chana chaat with onion, tomato and lemon. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

### Lunch

**`roti_thali.jpg`**: Roti, dal & greens

```
Top-down overhead food photograph of Roti, dal & greens: 2–3 rotis, 1 katori dal, 1 katori green leafy sabzi (palak, methi or sarson), curd and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`rice_thali.jpg`**: Rice, dal & greens

```
Top-down overhead food photograph of Rice, dal & greens: Rice, 1 katori dal or rajma, 1 katori green leafy sabzi, and curd. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`paneer_soya.jpg`**: Paneer or soya sabzi

```
Top-down overhead food photograph of Paneer or soya sabzi: 2 rotis or rice with 1 katori paneer or soya sabzi, salad and curd. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`chicken_fish.jpg`**: Chicken or fish curry

```
Top-down overhead food photograph of Chicken or fish curry: 2 rotis or rice with 1 katori chicken or fish curry, sabzi and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`rice_saag.jpg`**: Rice, dal & saag

```
Top-down overhead food photograph of Rice, dal & saag: Rice with 1 katori dal, 1 katori saag (sarson or palak) and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`kadhi_rice.jpg`**: Kadhi chawal

```
Top-down overhead food photograph of Kadhi chawal: Rice with 1 katori kadhi, 1 katori sabzi and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`rajma_rice.jpg`**: Rajma chawal

```
Top-down overhead food photograph of Rajma chawal: Rice with 1 katori rajma, salad and curd. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`sambar_rice.jpg`**: Sambar rice

```
Top-down overhead food photograph of Sambar rice: Rice with 1 katori sambar, 1 katori vegetable poriyal and curd. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`veg_pulao.jpg`**: Veg pulao & dal

```
Top-down overhead food photograph of Veg pulao & dal: 1 plate vegetable pulao with 1 katori dal and raita. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`chole_roti.jpg`**: Chole & roti

```
Top-down overhead food photograph of Chole & roti: 2 rotis with 1 katori chole, sabzi and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`bajra_saag.jpg`**: Bajra roti & saag

```
Top-down overhead food photograph of Bajra roti & saag: 2 bajra or makka rotis with sarson ka saag and a glass of buttermilk. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`palak_paneer.jpg`**: Palak paneer & roti

```
Top-down overhead food photograph of Palak paneer & roti: 2 rotis with 1 katori palak paneer, dal and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`moong_lauki.jpg`**: Moong dal & lauki

```
Top-down overhead food photograph of Moong dal & lauki: 2–3 rotis with 1 katori moong dal, lauki or tori sabzi, and curd. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`egg_bhurji_lunch.jpg`**: Egg bhurji & dal

```
Top-down overhead food photograph of Egg bhurji & dal: 2 rotis or rice with 1 katori egg bhurji, dal and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`fish_rice.jpg`**: Fish curry & rice

```
Top-down overhead food photograph of Fish curry & rice: Rice with 1 katori fish curry, sabzi and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`chicken_roti.jpg`**: Chicken curry & roti

```
Top-down overhead food photograph of Chicken curry & roti: 2 rotis with 1 katori chicken curry, dal and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

### Evening snack

**`makhana_milk.jpg`**: Makhana & milk

```
Top-down overhead food photograph of Makhana & milk: Roasted makhana or peanuts with a glass of milk. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`chana_gur.jpg`**: Chana & gur

```
Top-down overhead food photograph of Chana & gur: 1 katori roasted chana with a small piece of gur (jaggery). Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`sweet_potato.jpg`**: Sweet potato & chaas

```
Top-down overhead food photograph of Sweet potato & chaas: 1 boiled sweet potato or corn, and a glass of buttermilk. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`ragi_laddoo.jpg`**: Ragi laddoo & milk

```
Top-down overhead food photograph of Ragi laddoo & milk: 2 small ragi or til laddoos and a glass of milk. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`omelette.jpg`**: Omelette & roti

```
Top-down overhead food photograph of Omelette & roti: 1 vegetable omelette with a roti. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`corn_chaat.jpg`**: Corn chaat

```
Top-down overhead food photograph of Corn chaat: 1 katori boiled corn chaat with lemon. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`dhokla.jpg`**: Dhokla

```
Top-down overhead food photograph of Dhokla: 2–3 pieces of dhokla with green chutney. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`peanut_chaat.jpg`**: Peanut chaat

```
Top-down overhead food photograph of Peanut chaat: 1 katori boiled peanut chaat with onion and tomato. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`murmura_bhel.jpg`**: Murmura bhel

```
Top-down overhead food photograph of Murmura bhel: 1 katori bhel of murmura, roasted chana and peanuts (no fried sev). Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`dal_soup.jpg`**: Dal or vegetable soup

```
Top-down overhead food photograph of Dal or vegetable soup: 1 bowl hot dal or vegetable soup with a small roti or toast. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`paneer_tikka.jpg`**: Paneer tikka

```
Top-down overhead food photograph of Paneer tikka: A few pieces of grilled paneer tikka with mint chutney. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`chicken_soup.jpg`**: Chicken soup

```
Top-down overhead food photograph of Chicken soup: 1 bowl chicken soup. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`chana_til.jpg`**: Chana & til

```
Top-down overhead food photograph of Chana & til: 1 katori roasted chana with a spoon of roasted til. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

### Dinner

**`khichdi.jpg`**: Vegetable khichdi

```
Top-down overhead food photograph of Vegetable khichdi: 1 bowl vegetable khichdi (rice and moong dal) with curd. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`roti_dal_sabzi.jpg`**: Roti, dal & sabzi

```
Top-down overhead food photograph of Roti, dal & sabzi: 2 rotis with 1 katori dal and 1 katori seasonal sabzi. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`rajma_chole.jpg`**: Rajma or chole

```
Top-down overhead food photograph of Rajma or chole: 2 rotis or rice with 1 katori rajma or chole, and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`egg_curry.jpg`**: Egg curry

```
Top-down overhead food photograph of Egg curry: 2 rotis or rice with 1 katori egg curry and sabzi. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`fish_chicken_dinner.jpg`**: Fish or chicken

```
Top-down overhead food photograph of Fish or chicken: 2 rotis or rice with 1 katori fish or chicken, and sabzi. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`dalia_khichdi.jpg`**: Moong dal & dalia khichdi

```
Top-down overhead food photograph of Moong dal & dalia khichdi: 1 bowl moong dal and dalia khichdi with vegetables, and curd. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`palak_dal_roti.jpg`**: Palak dal & roti

```
Top-down overhead food photograph of Palak dal & roti: 2 rotis with 1 katori palak dal and lauki sabzi. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`methi_thepla.jpg`**: Methi thepla & curd

```
Top-down overhead food photograph of Methi thepla & curd: 2 methi theplas with 1 katori curd. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`paneer_bhurji_roti.jpg`**: Paneer bhurji & roti

```
Top-down overhead food photograph of Paneer bhurji & roti: 2 rotis with 1 katori paneer bhurji and sabzi. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`mixed_dal_roti.jpg`**: Mixed dal & roti

```
Top-down overhead food photograph of Mixed dal & roti: 2 rotis with 1 katori mixed dal (masoor, moong, arhar) and a green sabzi. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`rice_dal_sabzi.jpg`**: Rice, dal & sabzi

```
Top-down overhead food photograph of Rice, dal & sabzi: Rice with 1 katori dal, 1 katori seasonal sabzi and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`rasam_rice.jpg`**: Rasam rice

```
Top-down overhead food photograph of Rasam rice: Rice with 1 katori dal rasam and 1 katori beans or cabbage poriyal. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`soya_pulao.jpg`**: Soya pulao & raita

```
Top-down overhead food photograph of Soya pulao & raita: 1 plate soya and vegetable pulao with raita. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`masoor_rice.jpg`**: Masoor dal & rice

```
Top-down overhead food photograph of Masoor dal & rice: Rice with 1 katori masoor dal and 1 katori green sabzi. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`palak_dal_rice.jpg`**: Palak dal & rice

```
Top-down overhead food photograph of Palak dal & rice: Rice with 1 katori palak dal and salad. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

### Night feed snack

**`warm_milk.jpg`**: Warm milk

```
Top-down overhead food photograph of Warm milk: A glass of warm milk. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`nuts.jpg`**: Nuts or roasted chana

```
Top-down overhead food photograph of Nuts or roasted chana: A handful of nuts (almonds, walnuts) or roasted chana. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`banana_dates.jpg`**: Banana or dates

```
Top-down overhead food photograph of Banana or dates: A banana or 2 dates. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`ragi_porridge.jpg`**: Ragi porridge

```
Top-down overhead food photograph of Ragi porridge: A small bowl of ragi porridge made with milk (no added sugar). Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`makhana_night.jpg`**: Roasted makhana

```
Top-down overhead food photograph of Roasted makhana: A small katori of roasted makhana. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`apple_pear.jpg`**: Apple or pear

```
Top-down overhead food photograph of Apple or pear: An apple or a pear. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`khakhra.jpg`**: Khakhra

```
Top-down overhead food photograph of Khakhra: 2 khakhras or a small roti with a little ghee. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`paneer_night.jpg`**: Paneer cubes

```
Top-down overhead food photograph of Paneer cubes: A few cubes of paneer. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`chikki.jpg`**: Chikki

```
Top-down overhead food photograph of Chikki: 1 small piece of peanut or til chikki. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`egg_night.jpg`**: Boiled egg

```
Top-down overhead food photograph of Boiled egg: 1 boiled egg. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

**`chana_night.jpg`**: Roasted chana

```
Top-down overhead food photograph of Roasted chana: A small handful of roasted chana. Home-style Indian cooking, a real home portion, served in plain off-white ceramic or simple steel dishes on a beige linen cloth. Soft natural daylight from the left, warm cream and terracotta tones, gentle soft shadows, appetising but realistic, nothing extra on the table. No text, no logos, no hands, no people. Landscape 5:3 framing with the dish centred and some cloth around it.
```

## Kitchen drawings (40)

**Style prompt (paste first):**

```
You will make a set of 40 matching food illustrations for a kitchen picker in a mother's app. Every one: a single food item, soft 3D clay-like matte render, rounded forms, warm soft light, gentle shadow underneath, natural pastel colours, centred, slight top angle, isolated on pure white, no text, square 1:1. Keep this exact look for every item I ask for.
```

**`atta.png`**: wheat flour (atta) (Grains and flour)

```
A single soft 3D-style illustration of wheat flour (atta) in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`rice.png`**: rice (Grains and flour)

```
A single soft 3D-style illustration of rice in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`ragi.png`**: ragi (Grains and flour)

```
A single soft 3D-style illustration of ragi in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`millet.png`**: bajra, jowar or makka flour (Grains and flour)

```
A single soft 3D-style illustration of bajra, jowar or makka flour in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`oats.png`**: oats (Grains and flour)

```
A single soft 3D-style illustration of oats in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`dalia.png`**: dalia (Grains and flour)

```
A single soft 3D-style illustration of dalia in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`poha.png`**: poha (Grains and flour)

```
A single soft 3D-style illustration of poha in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`suji.png`**: suji (Grains and flour)

```
A single soft 3D-style illustration of suji in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`bread.png`**: bread (Grains and flour)

```
A single soft 3D-style illustration of bread in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`besan.png`**: besan (Grains and flour)

```
A single soft 3D-style illustration of besan in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`sattu.png`**: sattu (Grains and flour)

```
A single soft 3D-style illustration of sattu in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`murmura.png`**: murmura (Grains and flour)

```
A single soft 3D-style illustration of murmura in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`idli_dosa.png`**: idli or dosa batter (Grains and flour)

```
A single soft 3D-style illustration of idli or dosa batter in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`dal.png`**: dal (Dals and beans)

```
A single soft 3D-style illustration of dal in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`moong.png`**: moong (Dals and beans)

```
A single soft 3D-style illustration of moong in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`chana.png`**: chana (Dals and beans)

```
A single soft 3D-style illustration of chana in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`rajma.png`**: rajma (Dals and beans)

```
A single soft 3D-style illustration of rajma in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`soya.png`**: soya (Dals and beans)

```
A single soft 3D-style illustration of soya in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`milk.png`**: milk (Milk, curd and paneer)

```
A single soft 3D-style illustration of milk in a small glass or ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`curd.png`**: curd (Milk, curd and paneer)

```
A single soft 3D-style illustration of curd in a small glass or ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`paneer.png`**: paneer (Milk, curd and paneer)

```
A single soft 3D-style illustration of paneer in a small glass or ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`egg.png`**: eggs (Eggs, meat and fish)

```
A single soft 3D-style illustration of eggs on a small cream ceramic plate, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`meat.png`**: chicken or meat (Eggs, meat and fish)

```
A single soft 3D-style illustration of chicken or meat on a small cream ceramic plate, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`fish.png`**: fish (Eggs, meat and fish)

```
A single soft 3D-style illustration of fish on a small cream ceramic plate, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`greens.png`**: green leafy sabzi (Vegetables)

```
A single soft 3D-style illustration of green leafy sabzi on its own, fresh, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`vegetables.png`**: vegetables (Vegetables)

```
A single soft 3D-style illustration of vegetables on its own, fresh, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`potato.png`**: potatoes (Vegetables)

```
A single soft 3D-style illustration of potatoes on its own, fresh, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`sweet_potato.png`**: sweet potato (Vegetables)

```
A single soft 3D-style illustration of sweet potato on its own, fresh, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`corn.png`**: corn (Vegetables)

```
A single soft 3D-style illustration of corn on its own, fresh, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`fruit.png`**: fruit (Fruit)

```
A single soft 3D-style illustration of fruit on its own, fresh, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`apple.png`**: apples or pears (Fruit)

```
A single soft 3D-style illustration of apples or pears on its own, fresh, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`banana.png`**: bananas (Fruit)

```
A single soft 3D-style illustration of bananas on its own, fresh, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`coconut.png`**: coconut water (Fruit)

```
A single soft 3D-style illustration of coconut water on its own, fresh, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`nuts.png`**: almonds or walnuts (Nuts, seeds and more)

```
A single soft 3D-style illustration of almonds or walnuts in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`peanuts.png`**: peanuts (Nuts, seeds and more)

```
A single soft 3D-style illustration of peanuts in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`makhana.png`**: makhana (Nuts, seeds and more)

```
A single soft 3D-style illustration of makhana in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`til.png`**: til (Nuts, seeds and more)

```
A single soft 3D-style illustration of til in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`dates.png`**: dates (Fruit)

```
A single soft 3D-style illustration of dates on its own, fresh, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`gur.png`**: gur (Nuts, seeds and more)

```
A single soft 3D-style illustration of gur in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```

**`methi.png`**: methi seeds (Nuts, seeds and more)

```
A single soft 3D-style illustration of methi seeds in a small cream ceramic bowl, centred, seen from a slight top angle. Matte, clay-like render with smooth rounded forms, warm soft light, a gentle soft shadow underneath, natural pastel colours. One object only, nothing else. No text. Isolated on a pure white background, square 1:1.
```
