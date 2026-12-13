/**
 * Idempotent demo data for local development.
 *
 *   npm run seed
 *
 * Safe to run repeatedly: documents are matched by slug and updated in place.
 */
import mongoose from "mongoose"

import { Category } from "@/models/category"
import { Pizza } from "@/models/pizza"

const uri = process.env.MONGODB_URI
const dbName = process.env.MONGODB_DB ?? "pizzonic"

if (!uri) {
  console.error("MONGODB_URI is missing. Add it to .env.local first.")
  process.exit(1)
}

const mongoUri: string = uri

const categories = [
  {
    name: "Classic",
    slug: "classic",
    description: "The timeless favourites, done properly.",
    imageUrl: "",
    sortOrder: 1,
  },
  {
    name: "Gourmet",
    slug: "gourmet",
    description: "Bigger flavours and premium toppings.",
    imageUrl: "",
    sortOrder: 2,
  },
  {
    name: "Vegetarian",
    slug: "vegetarian",
    description: "Fresh vegetables, no meat.",
    imageUrl: "",
    sortOrder: 3,
  },
  {
    name: "Spicy",
    slug: "spicy",
    description: "For people who like a little heat.",
    imageUrl: "",
    sortOrder: 4,
  },
]

const pizzas = [
  {
    name: "Margherita",
    slug: "margherita",
    category: "classic",
    description: "Tomato, mozzarella and fresh basil.",
    price: 9.5,
    ingredients: ["Tomato", "Mozzarella", "Basil"],
    imageUrl:
      "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=800&q=80",
    isVegetarian: true,
  },
  {
    name: "Pepperoni",
    slug: "pepperoni",
    category: "classic",
    description: "Double pepperoni over a mozzarella base.",
    price: 11.5,
    ingredients: ["Tomato", "Mozzarella", "Pepperoni"],
    imageUrl:
      "https://images.unsplash.com/photo-1628840042765-356cda07504e?w=800&q=80",
  },
  {
    name: "Four Cheese",
    slug: "four-cheese",
    category: "gourmet",
    description: "Mozzarella, gorgonzola, parmesan and taleggio.",
    price: 13.5,
    ingredients: ["Mozzarella", "Gorgonzola", "Parmesan", "Taleggio"],
    imageUrl:
      "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=800&q=80",
    isVegetarian: true,
  },
  {
    name: "Prosciutto e Rucola",
    slug: "prosciutto-e-rucola",
    category: "gourmet",
    description: "Prosciutto, rocket and shaved parmesan.",
    price: 14.5,
    ingredients: ["Tomato", "Mozzarella", "Prosciutto", "Rocket", "Parmesan"],
    imageUrl:
      "https://images.unsplash.com/photo-1593560708920-61dd98c46a4e?w=800&q=80",
  },
  {
    name: "Garden Veggie",
    slug: "garden-veggie",
    category: "vegetarian",
    description: "Peppers, mushrooms, olives and red onion.",
    price: 11,
    ingredients: ["Tomato", "Mozzarella", "Peppers", "Mushrooms", "Olives"],
    imageUrl:
      "https://images.unsplash.com/photo-1595854341625-f33ee10dbf94?w=800&q=80",
    isVegetarian: true,
  },
  {
    name: "Spinach & Feta",
    slug: "spinach-and-feta",
    category: "vegetarian",
    description: "Spinach, feta and a hint of garlic.",
    price: 12,
    ingredients: ["Spinach", "Feta", "Garlic", "Mozzarella"],
    imageUrl:
      "https://images.unsplash.com/photo-1604382354936-07c5d9983bd3?w=800&q=80",
    isVegetarian: true,
  },
  {
    name: "Diavola",
    slug: "diavola",
    category: "spicy",
    description: "Spicy salami, chilli flakes and mozzarella.",
    price: 12.5,
    ingredients: ["Tomato", "Mozzarella", "Spicy salami", "Chilli flakes"],
    imageUrl:
      "https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?w=800&q=80",
    isSpicy: true,
  },
  {
    name: "Calabrese",
    slug: "calabrese",
    category: "spicy",
    description: "Nduja, roasted peppers and red onion.",
    price: 13.5,
    ingredients: ["Tomato", "Mozzarella", "Nduja", "Roasted peppers"],
    imageUrl:
      "https://images.unsplash.com/photo-1571997478779-2adcbbe9ab2f?w=800&q=80",
    isSpicy: true,
  },
]

async function main() {
  await mongoose.connect(mongoUri, { dbName })

  for (const category of categories) {
    await Category.findOneAndUpdate(
      { slug: category.slug },
      { $set: category },
      { upsert: true, returnDocument: "after" }
    )
  }

  const categoryIds = new Map(
    (await Category.find()).map((category) => [category.slug, category._id])
  )

  for (const pizza of pizzas) {
    const { category, ...fields } = pizza
    const categoryId = categoryIds.get(category)
    if (!categoryId) {
      throw new Error(`Unknown category slug: ${category}`)
    }

    await Pizza.findOneAndUpdate(
      { slug: fields.slug },
      {
        $set: {
          ...fields,
          categoryId,
          location: "Naples District",
          images: [fields.imageUrl],
          imageUrl: fields.imageUrl,
          status: "approved",
          rejectionReason: "",
        },
      },
      { upsert: true, returnDocument: "after" }
    )
  }

  const [categoryCount, pizzaCount] = await Promise.all([
    Category.countDocuments(),
    Pizza.countDocuments(),
  ])

  console.log(
    `Seeded ${categoryCount} categories and ${pizzaCount} pizzas in "${dbName}".`
  )

  await mongoose.disconnect()
}

main().catch(async (error) => {
  console.error(error)
  await mongoose.disconnect()
  process.exit(1)
})
