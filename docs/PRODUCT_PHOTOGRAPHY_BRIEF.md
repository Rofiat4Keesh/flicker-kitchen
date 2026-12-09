# Flicker Kitchen: product photography brief (200-product range)

Source: `Flicker_Kitchen_200_Product_Import_Completed.xlsx` (200 products, 10 categories × 20).
Shot list for every product: [`docs/product-photography-shot-list.xlsx`](product-photography-shot-list.xlsx)
(sheets: **Shot list**, **Style guide**, **Category direction**).

## What the source file does and does not tell us

The import file gives each product's **name, category, SKU, estimated size/weight, price and stock**.
It gives **no colours, materials, finishes, capacities or reference photos**. Every description is the
same generic sentence, and its Read Me says the image links are temporary and must be replaced
"with actual product photographs or approved supplier image URLs before publishing."

So this brief only directs **how** to photograph: backgrounds, light, angles, file format. It never says
what a product looks like. The photographer records what the real sample shows. Nothing may be added in
retouching that the product does not have: no extra pieces, colours or functions.

## Images per product (5, each a separate file)

| # | Shot | Purpose |
| --- | --- | --- |
| 1 | **Hero packshot**: plain seamless background, front three-quarter, product ~80% of the frame | Main shop image and listing tile |
| 2 | **Second angle**: side or back | Shape, handles, lids, bases |
| 3 | **Detail close-up**: the feature named in the product name (e.g. "with Hand Guard"), otherwise the main working part and material | Proves the named feature |
| 4 | **Lifestyle**: genuine use in a bright kitchen or home (setting per category) | Context and desirability |
| 5 | **Scale / contents**: sets show every piece in the box; electrical items show controls, plug or charger and cable; others in a hand | Size and what is included |

Counts from the file: 56 sets/pairs/trios, 15 electrical items, and 44 names with a "with …" feature.

No collages, split screens, text, badges, price stickers or logos on any photo.

## Brand look

- **Backgrounds**: Warm Cream `#FFF6ED`, Soft Grey `#E6E8EB` or pure white. Each category uses one (see the **Category direction** sheet), so shop grids look uniform.
- **Accents** (optional, small): Vibrant Orange `#FF7A00` or Sage `#9CB39E`, e.g. a napkin, a herb or a flower.
- **Props**: neutral, unbranded, real food the product can genuinely prepare, store or serve.
- **Light**: soft, diffused, daylight-balanced (5000–5600 K), the same direction within a category.

## Files

- Square 1:1. Masters ≥ 3000 × 3000 px. Shop export **2000 × 2000 px**, sRGB, JPEG q85 or WebP.
- Under **5 MB** each (Admin upload limit). JPEG, PNG or WebP.
- Names: `SKU-01-hero.jpg` … `SKU-05-scale.jpg` (the SKU without "&", e.g. `FK-DT-001`).
- Upload: Admin Portal → Products → product → Images, in shot order (the first image is the main photo), with alt text describing the photo.

## Until real photos exist

The shop shows a **branded category tile labelled "Photo coming soon"**:
`apps/storefront/public/placeholders/*.webp` (1600 × 1600, text-free, one per category).
It appears only where a product or category has no photo. It is never uploaded as a product image, so it
can never be mistaken for a photograph of the product. The Admin product list shows the same tile beside
"No image yet".

| Category | Tile |
| --- | --- |
| Food Preparation | `food-preparation.webp` |
| Kitchen Storage | `kitchen-storage.webp` |
| Dining & Tableware | `dining-tableware.webp` |
| Bakeware & Pastry | `bakeware-pastry.webp` |
| Kitchen Appliances | `kitchen-appliances.webp` |
| Kitchen Textiles | `kitchen-textiles.webp` |
| Cleaning & Utility | `cleaning-utility.webp` |
| Home Organisation | `home-organisation.webp` |
| Coffee & Tea | `coffee-tea.webp` |
| Outdoor & Entertaining | `outdoor-entertaining.webp` |
| any other | `general.webp` |

A category is matched by name, so the Admin categories should use these names.
