import "dotenv/config";
import mongoose from "mongoose";
import connectDB from "../config/db.js";
import { auth, connectAuthDB, database } from "../lib/auth.js";
import Batch, {
  type BatchReviewRecord,
} from "../modules/batch/models/batch.model.js";
import Crop from "../modules/crop/models/crop.model.js";
import Order from "../modules/order/models/order.model.js";
import Payment from "../modules/payment/models/payment.model.js";

type UserRole = "user" | "operator" | "admin";
type SeedPaymentStatus = "unpaid" | "paid" | "refund_pending";
type SeedOrderStatus =
  | "pending"
  | "confirmed"
  | "dispatched"
  | "delivered"
  | "failed"
  | "cancelled";

const wikiImage = (file: string): string =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=900`;

const daysFromNow = (days: number, hour = 12): Date => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(hour, 0, 0, 0);
  return date;
};

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

const adminEmail = (
  process.env.SEED_ADMIN_EMAIL || "admin@krishihaat.test"
).toLowerCase();
const adminPassword = process.env.SEED_ADMIN_PASSWORD || "Admin123";

const operator1Email = (
  process.env.SEED_OPERATOR_EMAIL || "operator@krishihaat.test"
).toLowerCase();
const operator2Email = (
  process.env.SEED_OPERATOR_2_EMAIL || "farmer@krishihaat.test"
).toLowerCase();
const operator3Email = (
  process.env.SEED_OPERATOR_3_EMAIL || "newfarm@krishihaat.test"
).toLowerCase();
const operatorPassword = process.env.SEED_OPERATOR_PASSWORD || "Operator123";

const buyer1Email = (
  process.env.SEED_USER_EMAIL || "buyer@krishihaat.test"
).toLowerCase();
const buyer2Email = (
  process.env.SEED_USER_2_EMAIL || "buyer2@krishihaat.test"
).toLowerCase();
const buyerPassword = process.env.SEED_USER_PASSWORD || "Buyer123";

interface SeedUserInput {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  isVerified: boolean;
  phone: string;
  district: string;
  address: string;
  farmName?: string;
}

interface SeedUser extends SeedUserInput {
  id: string;
}

const createSeedUser = async (input: SeedUserInput): Promise<SeedUser> => {
  const email = input.email.toLowerCase();
  const users = database.collection("user");

  const existing = await users.findOne({ email });
  if (existing) {
    // Never overwrite an existing account's password or profile. Only make sure
    // the configured demo account has the role/verification it needs.
    await users.updateOne(
      { _id: existing._id },
      {
        $set: {
          role: input.role,
          isVerified: input.isVerified,
          emailVerified: true,
          updatedAt: new Date(),
        },
      }
    );
    return {
      ...input,
      email,
      id: String(existing.id ?? existing._id),
    };
  }

  // Better Auth sanitizes roles on sign-up, so admins are created as operators
  // first and then promoted directly in MongoDB.
  const requestedRole = input.role === "user" ? "user" : "operator";

  const result = await auth.api.signUpEmail({
    body: {
      name: input.name,
      email,
      password: input.password,
      role: requestedRole,
      phone: input.phone,
      district: input.district,
      address: input.address,
      ...(input.farmName ? { farmName: input.farmName } : {}),
    },
  });

  await users.updateOne(
    { email },
    {
      $set: {
        role: input.role,
        isVerified: input.isVerified,
        emailVerified: true,
        updatedAt: new Date(),
      },
    }
  );

  return { ...input, email, id: String(result.user.id) };
};

interface CropSeed {
  name: string;
  category:
    | "Fruit"
    | "Vegetable"
    | "Rice & Grain"
    | "Fish"
    | "Honey & Dairy"
    | "Spice";
  imageFile: string;
  season: string;
  description: string;
}

const cropSeeds: CropSeed[] = [
  {
    name: "Mango",
    category: "Fruit",
    imageFile: "Mangos_-_single_and_halved.jpg",
    season: "May – July",
    description:
      "Sweet, fragrant Bangladeshi mangoes picked at peak ripeness from orchard trees in Rajshahi and Chapainawabganj.",
  },
  {
    name: "Lychee",
    category: "Fruit",
    imageFile: "Litchi_chinensis_fruits.JPG",
    season: "May – June",
    description:
      "Juicy Bombai and China-3 lychees harvested in the cool early morning so they reach your home fresh.",
  },
  {
    name: "Pineapple",
    category: "Fruit",
    imageFile: "കൈതച്ചക്ക.jpg",
    season: "June – August",
    description:
      "Golden hill pineapples grown on the sloping orchards of Sylhet and Moulvibazar with bright natural sweetness.",
  },
  {
    name: "Guava",
    category: "Fruit",
    imageFile: "Guava_pink_fruit.jpg",
    season: "July – October",
    description:
      "Crisp Thai and deshi guavas rich in vitamin C, perfect for snacking, jams, and fresh juices.",
  },
  {
    name: "Watermelon",
    category: "Fruit",
    imageFile: "Taiwan_2009_Tainan_City_Organic_Farm_Watermelon_FRD_7962.jpg",
    season: "April – June",
    description:
      "Field-ripened watermelons with deep red flesh and refreshing sweetness from riverbed farms.",
  },
  {
    name: "Jackfruit",
    category: "Fruit",
    imageFile: "The_jackfruit_is_holding_on_to_the_tree.jpg",
    season: "May – August",
    description:
      "Aromatic jackfruit varieties from homestead gardens, harvested at the right stage for sweet golden bulbs.",
  },
  {
    name: "Banana",
    category: "Fruit",
    imageFile: "Bananavarieties.jpg",
    season: "Year-round",
    description:
      "Naturally ripened Sagor, Sabri, and Champa bananas sourced directly from family orchards.",
  },
  {
    name: "Tomato",
    category: "Vegetable",
    imageFile: "Tomato_je.jpg",
    season: "November – March",
    description:
      "Firm, vine-ripened winter tomatoes with balanced sweetness, ideal for curries, salads, and sauces.",
  },
  {
    name: "Brinjal",
    category: "Vegetable",
    imageFile: "Solanum_melongena_24_08_2012_(1).JPG",
    season: "Year-round",
    description:
      "Glossy, tender long and round brinjals grown with careful pest management for everyday Bangladeshi cooking.",
  },
  {
    name: "Okra",
    category: "Vegetable",
    imageFile: "Hong_Kong_Okra_Aug_25_2012.JPG",
    season: "April – September",
    description:
      "Young, tender okra pods picked daily so they stay crisp and never stringy.",
  },
  {
    name: "Potato",
    category: "Vegetable",
    imageFile: "Patates.jpg",
    season: "December – March",
    description:
      "Freshly dug Bogura and Munshiganj potatoes with smooth skin, ideal for bharta, curries, and chips.",
  },
  {
    name: "Cauliflower",
    category: "Vegetable",
    imageFile: "Chou-fleur_02.jpg",
    season: "November – February",
    description:
      "Compact, milky-white winter cauliflower heads harvested with leaves intact to keep them fresh.",
  },
  {
    name: "Garlic",
    category: "Vegetable",
    imageFile: "Garlic_bulbs_and_cloves.jpg",
    season: "December – March",
    description:
      "Strongly aromatic deshi garlic with tight cloves, freshly harvested from northern Bangladesh.",
  },
  {
    name: "Onion",
    category: "Vegetable",
    imageFile: "Mixed_onions.jpg",
    season: "December – April",
    description:
      "Well-cured red onions from Rajshahi and Faridpur with deep flavor and long shelf life.",
  },
  {
    name: "Brown Rice",
    category: "Rice & Grain",
    imageFile: "Reis_-_Sorte_C_voll.jpg",
    season: "Boro: April – May, Aman: November – December",
    description:
      "Unpolished aromatic miniket and brown rice milled gently to retain the bran and natural aroma.",
  },
  {
    name: "Hilsa",
    category: "Fish",
    imageFile: "BHilsa123.jpg",
    season: "June – October",
    description:
      "Silver hilsa from the Padma–Meghna river system, iced immediately and delivered the same day.",
  },
  {
    name: "Mustard Honey",
    category: "Honey & Dairy",
    imageFile: "Dipper_stick_and_honey_in_a_jar.jpg",
    season: "December – March",
    description:
      "Raw, unfiltered honey collected from mustard flower fields, naturally crystallizing in cooler weather.",
  },
  {
    name: "Cow Milk",
    category: "Honey & Dairy",
    imageFile: "Glass_of_Milk_(33657535532).jpg",
    season: "Year-round",
    description:
      "Pure morning milk from grass-fed local cows, chilled quickly without added water or powder.",
  },
  {
    name: "Green Chili",
    category: "Spice",
    imageFile: "Madame_Jeanette_and_other_chillies.jpg",
    season: "Year-round",
    description:
      "Bright, fresh green chilies with lively heat, hand-picked from smallholder farms.",
  },
  {
    name: "Turmeric",
    category: "Spice",
    imageFile: "Curcuma_longa_roots.jpg",
    season: "January – March",
    description:
      "High-curcumin hill turmeric roots, slow-dried and stone-ground for deep color and earthy aroma.",
  },
];

interface BatchSeed {
  slug: string;
  cropName: string;
  title: string;
  description: string;
  operatorKey: "op1" | "op2";
  district: string;
  harvestOffsetDays: number;
  totalKg: number;
  pricePerKg: number;
  minOrderKg: number;
  deliveryCharge: number;
  status: "open" | "dispatched" | "delivered" | "cancelled";
  createdDaysAgo: number;
}

const batchSeeds: BatchSeed[] = [
  {
    slug: "fazli-mango",
    cropName: "Mango",
    title: "Rajshahi Fazli Mango — Tree-Ripened Harvest",
    description:
      "Our Fazli mangoes are left on the tree until the aroma turns sweet and the skin glows golden. Each fruit is hand-picked with a short stem, wrapped in paper, and packed in ventilated crates so it arrives at your door ready to ripen at home. Order now and taste the slow sweetness of a Rajshahi summer.",
    operatorKey: "op1",
    district: "Rajshahi",
    harvestOffsetDays: 14,
    totalKg: 120,
    pricePerKg: 145,
    minOrderKg: 5,
    deliveryCharge: 60,
    status: "open",
    createdDaysAgo: 8,
  },
  {
    slug: "natore-lychee",
    cropName: "Lychee",
    title: "Natore Bombai Lychee — Morning Picked",
    description:
      "Bunches are cut before sunrise while the air is still cool, then sorted for size and color. Bombai lychees are known for their small shiny seed, thick sweet flesh, and delicate floral scent. Because lychees lose freshness quickly, we pack only what is pre-ordered and send them out the same morning.",
    operatorKey: "op1",
    district: "Natore",
    harvestOffsetDays: 9,
    totalKg: 80,
    pricePerKg: 220,
    minOrderKg: 3,
    deliveryCharge: 70,
    status: "open",
    createdDaysAgo: 7,
  },
  {
    slug: "bogura-potato",
    cropName: "Potato",
    title: "Bogura New Potato — Fresh From The Soil",
    description:
      "New-season Bogura potatoes are lifted gently and cured in the shade for a day so the skin sets without chemicals. They cook quickly, mash smoothly, and keep a naturally sweet earthy flavor. Perfect for family kitchens, small restaurants, and bulk winter stock.",
    operatorKey: "op1",
    district: "Bogura",
    harvestOffsetDays: 18,
    totalKg: 300,
    pricePerKg: 38,
    minOrderKg: 10,
    deliveryCharge: 80,
    status: "open",
    createdDaysAgo: 6,
  },
  {
    slug: "rajshahi-tomato",
    cropName: "Tomato",
    title: "Rajshahi Winter Tomato — Greenhouse Harvest",
    description:
      "Protected greenhouse tomatoes picked at the breaker stage so they travel well and ripen evenly on your counter. Firm, juicy, and full of winter flavor for salads, curries, and homemade sauce. This small harvest sold out quickly — thank you to everyone who pre-ordered.",
    operatorKey: "op1",
    district: "Rajshahi",
    harvestOffsetDays: 7,
    totalKg: 150,
    pricePerKg: 45,
    minOrderKg: 5,
    deliveryCharge: 65,
    status: "open",
    createdDaysAgo: 10,
  },
  {
    slug: "chapai-mango",
    cropName: "Mango",
    title: "Chapainawabganj Gopalbhog Mango — Gift Grade",
    description:
      "Gopalbhog is the early-season favorite: thin skin, fiber-free flesh, and a honeyed perfume. This gift-grade harvest is selected fruit by fruit, wrapped individually, and packed in a single layer. Every crate is dispatched with care and ready to share with family and friends.",
    operatorKey: "op1",
    district: "Chapainawabganj",
    harvestOffsetDays: 2,
    totalKg: 100,
    pricePerKg: 165,
    minOrderKg: 5,
    deliveryCharge: 90,
    status: "dispatched",
    createdDaysAgo: 12,
  },
  {
    slug: "naogaon-rice",
    cropName: "Brown Rice",
    title: "Naogaon Aromatic Miniket Rice — New Crop",
    description:
      "Grown in the red-soil fields of Naogaon and milled lightly so the bran stays intact. This aromatic miniket has a nutty fragrance while cooking and separate fluffy grains. Stored in breathable jute sacks without polish or artificial whitening.",
    operatorKey: "op1",
    district: "Naogaon",
    harvestOffsetDays: -10,
    totalKg: 500,
    pricePerKg: 78,
    minOrderKg: 10,
    deliveryCharge: 100,
    status: "delivered",
    createdDaysAgo: 85,
  },
  {
    slug: "rajshahi-honey",
    cropName: "Mustard Honey",
    title: "Rajshahi Raw Mustard Honey — Unfiltered",
    description:
      "Collected from our own mustard fields at the end of winter and strained only through muslin cloth. Expect a bright golden color, floral aroma, and gentle natural crystallization in cool weather. Each jar is filled to order from the season's fresh harvest.",
    operatorKey: "op1",
    district: "Rajshahi",
    harvestOffsetDays: 25,
    totalKg: 60,
    pricePerKg: 620,
    minOrderKg: 2,
    deliveryCharge: 70,
    status: "open",
    createdDaysAgo: 4,
  },
  {
    slug: "sylhet-pineapple",
    cropName: "Pineapple",
    title: "Sylhet Hill Pineapple — Sweet & Juicy",
    description:
      "Grown on the red hill slopes around Sylhet, these pineapples develop slowly in dappled sunlight for deep golden flesh. Each fruit is harvested at full maturity with the crown intact and cushioned in straw for the journey. Enjoy fresh slices, juice, or a refreshing summer cooler.",
    operatorKey: "op2",
    district: "Sylhet",
    harvestOffsetDays: 12,
    totalKg: 200,
    pricePerKg: 55,
    minOrderKg: 5,
    deliveryCharge: 85,
    status: "open",
    createdDaysAgo: 8,
  },
  {
    slug: "sylhet-chili",
    cropName: "Green Chili",
    title: "Sylhet Green Chili — Garden Fresh",
    description:
      "Tender green chilies picked early in the morning from raised beds and sorted for uniform size. They bring a clean, bright heat to bhorta, curries, and pickles. Packed in small breathable baskets so the pods stay crisp and never sweat.",
    operatorKey: "op2",
    district: "Sylhet",
    harvestOffsetDays: 11,
    totalKg: 90,
    pricePerKg: 120,
    minOrderKg: 2,
    deliveryCharge: 60,
    status: "open",
    createdDaysAgo: 6,
  },
  {
    slug: "sylhet-guava",
    cropName: "Guava",
    title: "Sylhet Thai Guava — Crisp & Fragrant",
    description:
      "Large, pale-green Thai guavas with crunchy flesh, few seeds, and a light floral aroma. Our trees are grown with organic compost and hand-thinned so every fruit gets full sunlight. Wonderful eaten fresh with a sprinkle of chili salt or blended into juice.",
    operatorKey: "op2",
    district: "Sylhet",
    harvestOffsetDays: 16,
    totalKg: 150,
    pricePerKg: 65,
    minOrderKg: 5,
    deliveryCharge: 75,
    status: "open",
    createdDaysAgo: 5,
  },
  {
    slug: "sylhet-okra",
    cropName: "Okra",
    title: "Sylhet Tender Okra — Hand Picked",
    description:
      "Picked small and young every other day so the pods stay tender and snap cleanly. No woody stems, no stringy edges — just fresh okra ready for stir-fries and bhindi masala. Packed loosely to protect the delicate pods on the way to you.",
    operatorKey: "op2",
    district: "Sylhet",
    harvestOffsetDays: 8,
    totalKg: 110,
    pricePerKg: 50,
    minOrderKg: 5,
    deliveryCharge: 70,
    status: "open",
    createdDaysAgo: 4,
  },
  {
    slug: "sylhet-turmeric",
    cropName: "Turmeric",
    title: "Sylhet Hill Turmeric — High Curcumin",
    description:
      "A small-batch harvest from upland plots where turmeric grows slowly and develops deep orange roots. We boil, sun-dry, and stone-grind in small lots to protect color and aroma. This season's batch has already been delivered and reviewed by our early buyers.",
    operatorKey: "op2",
    district: "Sylhet",
    harvestOffsetDays: -15,
    totalKg: 120,
    pricePerKg: 320,
    minOrderKg: 2,
    deliveryCharge: 80,
    status: "delivered",
    createdDaysAgo: 55,
  },
  {
    slug: "sylhet-brinjal",
    cropName: "Brinjal",
    title: "Sylhet Long Brinjal — Farmer Selected",
    description:
      "Long, glossy purple brinjals harvested young while the skin is still mirror-smooth and the flesh is seedless. Our farmers pick only the straightest pods for pre-orders and pack them in padded crates with leaf lining. Ideal for smoky bhorta and rich curries.",
    operatorKey: "op2",
    district: "Sylhet",
    harvestOffsetDays: 3,
    totalKg: 140,
    pricePerKg: 48,
    minOrderKg: 5,
    deliveryCharge: 65,
    status: "dispatched",
    createdDaysAgo: 8,
  },
  {
    slug: "sylhet-watermelon",
    cropName: "Watermelon",
    title: "Sylhet Early Watermelon — Field Ripened",
    description:
      "An early-summer watermelon harvest that was sadly cancelled after unseasonal rain damaged part of the crop. Existing pre-orders are marked for refund. We hope to bring this variety back next season.",
    operatorKey: "op2",
    district: "Sylhet",
    harvestOffsetDays: 5,
    totalKg: 250,
    pricePerKg: 32,
    minOrderKg: 10,
    deliveryCharge: 95,
    status: "cancelled",
    createdDaysAgo: 25,
  },
  {
    slug: "moulvi-garlic",
    cropName: "Garlic",
    title: "Moulvibazar Deshi Garlic — Fresh Harvest",
    description:
      "Small-bulb deshi garlic with tight cloves and strong aroma, grown on family plots in the hills of Moulvibazar. Harvested fresh, dried under shade, and trimmed by hand for clean bulbs. A little goes a long way in everyday cooking.",
    operatorKey: "op2",
    district: "Moulvibazar",
    harvestOffsetDays: 20,
    totalKg: 100,
    pricePerKg: 190,
    minOrderKg: 3,
    deliveryCharge: 75,
    status: "open",
    createdDaysAgo: 3,
  },
];

interface OrderSeed {
  tranId: string;
  batchSlug: string;
  buyerKey: "buyer1" | "buyer2";
  quantityKg: number;
  status: SeedOrderStatus;
  paymentStatus: SeedPaymentStatus;
  createdAt: Date;
  cardType?: string;
  paymentRecord: "VALID" | "FAILED" | "CANCELLED" | null;
}

const orderSeeds: OrderSeed[] = [
  {
    tranId: "KH-SEED-0001",
    batchSlug: "naogaon-rice",
    buyerKey: "buyer1",
    quantityKg: 50,
    status: "delivered",
    paymentStatus: "paid",
    createdAt: daysFromNow(-75, 9),
    cardType: "VISA",
    paymentRecord: "VALID",
  },
  {
    tranId: "KH-SEED-0002",
    batchSlug: "naogaon-rice",
    buyerKey: "buyer2",
    quantityKg: 100,
    status: "delivered",
    paymentStatus: "paid",
    createdAt: daysFromNow(-40, 15),
    cardType: "BKash",
    paymentRecord: "VALID",
  },
  {
    tranId: "KH-SEED-0003",
    batchSlug: "sylhet-turmeric",
    buyerKey: "buyer2",
    quantityKg: 20,
    status: "delivered",
    paymentStatus: "paid",
    createdAt: daysFromNow(-35, 11),
    cardType: "Mastercard",
    paymentRecord: "VALID",
  },
  {
    tranId: "KH-SEED-0004",
    batchSlug: "sylhet-watermelon",
    buyerKey: "buyer1",
    quantityKg: 50,
    status: "cancelled",
    paymentStatus: "refund_pending",
    createdAt: daysFromNow(-20, 10),
    cardType: "VISA",
    paymentRecord: "VALID",
  },
  {
    tranId: "KH-SEED-0005",
    batchSlug: "rajshahi-tomato",
    buyerKey: "buyer2",
    quantityKg: 150,
    status: "confirmed",
    paymentStatus: "paid",
    createdAt: daysFromNow(-6, 14),
    cardType: "VISA",
    paymentRecord: "VALID",
  },
  {
    tranId: "KH-SEED-0006",
    batchSlug: "chapai-mango",
    buyerKey: "buyer1",
    quantityKg: 60,
    status: "dispatched",
    paymentStatus: "paid",
    createdAt: daysFromNow(-5, 13),
    cardType: "Nagad",
    paymentRecord: "VALID",
  },
  {
    tranId: "KH-SEED-0007",
    batchSlug: "sylhet-brinjal",
    buyerKey: "buyer1",
    quantityKg: 50,
    status: "dispatched",
    paymentStatus: "paid",
    createdAt: daysFromNow(-4, 9),
    cardType: "BKash",
    paymentRecord: "VALID",
  },
  {
    tranId: "KH-SEED-0008",
    batchSlug: "bogura-potato",
    buyerKey: "buyer1",
    quantityKg: 40,
    status: "confirmed",
    paymentStatus: "paid",
    createdAt: daysFromNow(-2, 16),
    cardType: "BKash",
    paymentRecord: "VALID",
  },
  {
    tranId: "KH-SEED-0009",
    batchSlug: "bogura-potato",
    buyerKey: "buyer1",
    quantityKg: 15,
    status: "failed",
    paymentStatus: "unpaid",
    createdAt: daysFromNow(-3, 12),
    paymentRecord: "FAILED",
  },
  {
    tranId: "KH-SEED-0010",
    batchSlug: "sylhet-okra",
    buyerKey: "buyer2",
    quantityKg: 10,
    status: "failed",
    paymentStatus: "unpaid",
    createdAt: daysFromNow(-2, 10),
    paymentRecord: "CANCELLED",
  },
  {
    tranId: "KH-SEED-0011",
    batchSlug: "fazli-mango",
    buyerKey: "buyer2",
    quantityKg: 10,
    status: "pending",
    paymentStatus: "unpaid",
    createdAt: daysFromNow(-1, 11),
    paymentRecord: null,
  },
];

interface ReviewSeed {
  batchSlug: string;
  tranId: string;
  buyerKey: "buyer1" | "buyer2";
  rating: number;
  comment: string;
  createdAt: Date;
}

const reviewSeeds: ReviewSeed[] = [
  {
    batchSlug: "naogaon-rice",
    tranId: "KH-SEED-0001",
    buyerKey: "buyer1",
    rating: 5,
    comment:
      "Beautiful fragrance when cooked and the grains stay separate. The jute-sack packing kept everything clean and dry.",
    createdAt: daysFromNow(-73, 18),
  },
  {
    batchSlug: "naogaon-rice",
    tranId: "KH-SEED-0002",
    buyerKey: "buyer2",
    rating: 4,
    comment:
      "Really good rice for the price. Delivery to Chattogram took a little longer than expected but the quality was worth it.",
    createdAt: daysFromNow(-38, 18),
  },
  {
    batchSlug: "sylhet-turmeric",
    tranId: "KH-SEED-0003",
    buyerKey: "buyer2",
    rating: 5,
    comment:
      "Deep orange color and such a strong aroma. One spoon colors the whole curry pot.",
    createdAt: daysFromNow(-33, 18),
  },
];

interface SeededBatch {
  id: mongoose.Types.ObjectId;
  doc: BatchSeed & {
    cropImage: string;
    category: CropSeed["category"];
  };
}

const seed = async (): Promise<void> => {
  await connectDB();
  await connectAuthDB();

  // This seed is non-destructive and idempotent: it only creates missing demo
  // documents (matched by email/name/title/tranId) and never deletes or resets
  // existing users, crops, batches, orders or payments.
  console.log("Ensuring demo accounts (existing accounts are reused)...");
  const admin = await createSeedUser({
    name: "KrishiHaat Admin",
    email: adminEmail,
    password: adminPassword,
    role: "admin",
    isVerified: true,
    phone: "01700000001",
    district: "Dhaka",
    address: "KrishiHaat HQ, Gulshan, Dhaka",
  });

  const operator1 = await createSeedUser({
    name: "Rahim Uddin",
    email: operator1Email,
    password: operatorPassword,
    role: "operator",
    isVerified: true,
    phone: "01712345601",
    district: "Rajshahi",
    address: "Sardah, Charghat, Rajshahi",
    farmName: "Padma Fresh Agro",
  });

  const operator2 = await createSeedUser({
    name: "Karim Mia",
    email: operator2Email,
    password: operatorPassword,
    role: "operator",
    isVerified: true,
    phone: "01712345602",
    district: "Sylhet",
    address: "Jaintiapur, Sylhet",
    farmName: "Sylhet Green Valley",
  });

  await createSeedUser({
    name: "Nusrat Jahan",
    email: operator3Email,
    password: operatorPassword,
    role: "operator",
    isVerified: false,
    phone: "01712345603",
    district: "Chattogram",
    address: "Hathazari, Chattogram",
    farmName: "Chattogram Hills Farm",
  });

  const buyer1 = await createSeedUser({
    name: "Ayesha Rahman",
    email: buyer1Email,
    password: buyerPassword,
    role: "user",
    isVerified: true,
    phone: "01812345601",
    district: "Dhaka",
    address: "House 14, Road 7, Dhanmondi, Dhaka",
  });

  const buyer2 = await createSeedUser({
    name: "Tanvir Hasan",
    email: buyer2Email,
    password: buyerPassword,
    role: "user",
    isVerified: true,
    phone: "01812345602",
    district: "Chattogram",
    address: "Flat 3B, Khulshi, Chattogram",
  });

  if (!admin.id) throw new Error("Failed to create admin account");

  const usersByKey = {
    op1: operator1,
    op2: operator2,
    buyer1,
    buyer2,
  };

  console.log("Ensuring crops...");
  const cropsByName = new Map<string, CropSeed & { id: mongoose.Types.ObjectId }>();

  for (const cropSeed of cropSeeds) {
    let crop = await Crop.findOne({ name: cropSeed.name });
    if (!crop) {
      crop = await Crop.create({
        name: cropSeed.name,
        category: cropSeed.category,
        image: wikiImage(cropSeed.imageFile),
        season: cropSeed.season,
        description: cropSeed.description,
        isActive: true,
      });
    }
    cropsByName.set(cropSeed.name, {
      ...cropSeed,
      id: crop._id as mongoose.Types.ObjectId,
    });
  }

  console.log("Ensuring harvest batches...");
  const batchesBySlug = new Map<string, SeededBatch>();

  // Seed orders in confirmed/dispatched/delivered states have already consumed
  // stock, so batches created for the first time start with that stock reserved.
  const seededSoldBySlug = new Map<string, number>();
  for (const orderSeed of orderSeeds) {
    if (
      ["confirmed", "dispatched", "delivered"].includes(orderSeed.status)
    ) {
      seededSoldBySlug.set(
        orderSeed.batchSlug,
        (seededSoldBySlug.get(orderSeed.batchSlug) ?? 0) + orderSeed.quantityKg
      );
    }
  }

  for (const batchSeed of batchSeeds) {
    const crop = cropsByName.get(batchSeed.cropName);
    if (!crop) {
      throw new Error(`Unknown crop in batch seed: ${batchSeed.cropName}`);
    }

    const operator = usersByKey[batchSeed.operatorKey];
    const harvestDate = daysFromNow(batchSeed.harvestOffsetDays);

    let batch = await Batch.findOne({
      operatorEmail: operator.email,
      title: batchSeed.title,
    });
    if (!batch) {
      const soldKg = seededSoldBySlug.get(batchSeed.slug) ?? 0;
      batch = await Batch.create({
        cropId: crop.id,
        cropName: crop.name,
        category: crop.category,
        title: batchSeed.title,
        description: batchSeed.description,
        image: wikiImage(crop.imageFile),
        district: batchSeed.district,
        harvestDate,
        totalKg: batchSeed.totalKg,
        availableKg: Math.max(0, batchSeed.totalKg - soldKg),
        pricePerKg: batchSeed.pricePerKg,
        minOrderKg: batchSeed.minOrderKg,
        deliveryCharge: batchSeed.deliveryCharge,
        status: batchSeed.status,
        operatorName: operator.name,
        operatorEmail: operator.email,
        farmName: operator.farmName || operator.name,
        createdAt: daysFromNow(-batchSeed.createdDaysAgo, 8),
      });
    }

    batchesBySlug.set(batchSeed.slug, {
      id: batch._id as mongoose.Types.ObjectId,
      doc: {
        ...batchSeed,
        cropImage: wikiImage(crop.imageFile),
        category: crop.category,
      },
    });
  }

  console.log("Ensuring orders and payments...");
  const ordersByTranId = new Map<
    string,
    { id: mongoose.Types.ObjectId; totalAmount: number }
  >();

  for (const orderSeed of orderSeeds) {
    const batchEntry = batchesBySlug.get(orderSeed.batchSlug);
    if (!batchEntry) {
      throw new Error(`Unknown batch in order seed: ${orderSeed.batchSlug}`);
    }
    const { doc: batch } = batchEntry;
    const buyer = usersByKey[orderSeed.buyerKey];
    const operator = usersByKey[batch.operatorKey];

    let order = await Order.findOne({ tranId: orderSeed.tranId });
    if (!order) {
      const totalAmount = roundMoney(
        orderSeed.quantityKg * batch.pricePerKg + batch.deliveryCharge
      );
      order = await Order.create({
        batchId: batchEntry.id,
        batchTitle: batch.title,
        cropName: batch.cropName,
        image: batch.cropImage,
        harvestDate: daysFromNow(batch.harvestOffsetDays),
        operatorEmail: operator.email,
        farmName: operator.farmName || operator.name,
        buyerName: buyer.name,
        buyerEmail: buyer.email,
        buyerPhone: buyer.phone,
        deliveryAddress: buyer.address,
        deliveryDistrict: buyer.district,
        quantityKg: orderSeed.quantityKg,
        pricePerKg: batch.pricePerKg,
        deliveryCharge: batch.deliveryCharge,
        totalAmount,
        status: orderSeed.status,
        paymentStatus: orderSeed.paymentStatus,
        tranId: orderSeed.tranId,
        createdAt: orderSeed.createdAt,
      });
    }

    const orderEntry = {
      id: order._id as mongoose.Types.ObjectId,
      totalAmount: Number(order.totalAmount),
    };
    ordersByTranId.set(orderSeed.tranId, orderEntry);

    if (orderSeed.paymentRecord) {
      const existingPayment = await Payment.findOne({
        tranId: orderSeed.tranId,
        status: orderSeed.paymentRecord,
      });
      if (!existingPayment) {
        await Payment.create({
          orderId: orderEntry.id,
          batchId: batchEntry.id,
          tranId: orderSeed.tranId,
          valId:
            orderSeed.paymentRecord === "VALID"
              ? `SEEDVAL-${orderSeed.tranId}`
              : "",
          amount: orderEntry.totalAmount,
          currency: "BDT",
          status: orderSeed.paymentRecord,
          cardType:
            orderSeed.paymentRecord === "VALID"
              ? orderSeed.cardType || "SSLCommerz"
              : "",
          buyerEmail: buyer.email,
          operatorEmail: operator.email,
          cropName: batch.cropName,
          createdAt: orderSeed.createdAt,
        });
      }
    }
  }

  console.log("Ensuring delivered-order reviews and ratings...");
  for (const batchSeed of batchSeeds) {
    const batchEntry = batchesBySlug.get(batchSeed.slug);
    if (!batchEntry) continue;

    const batchReviews = reviewSeeds.filter(
      (reviewSeed) => reviewSeed.batchSlug === batchSeed.slug
    );
    if (batchReviews.length === 0) continue;

    const batchDoc = await Batch.findById(batchEntry.id);
    if (!batchDoc) continue;

    let changed = false;
    for (const reviewSeed of batchReviews) {
      const orderEntry = ordersByTranId.get(reviewSeed.tranId);
      const buyer = usersByKey[reviewSeed.buyerKey];
      if (!orderEntry) continue;
      const exists = batchDoc.reviews.some(
        (review: BatchReviewRecord) =>
          String(review.orderId) === String(orderEntry.id)
      );
      if (exists) continue;

      batchDoc.reviews.push({
        orderId: orderEntry.id,
        userId: buyer.id,
        buyerName: buyer.name,
        rating: reviewSeed.rating,
        comment: reviewSeed.comment,
        createdAt: reviewSeed.createdAt,
      });
      changed = true;
    }

    if (changed) {
      batchDoc.ratingSum = batchDoc.reviews.reduce(
        (sum: number, review: BatchReviewRecord) => sum + review.rating,
        0
      );
      batchDoc.ratingCount = batchDoc.reviews.length;
      batchDoc.rating =
        batchDoc.ratingCount > 0
          ? Math.round((batchDoc.ratingSum / batchDoc.ratingCount) * 10) / 10
          : 0;
      await batchDoc.save();
    }
  }

  const [
    cropCount,
    batchCount,
    orderCount,
    paymentCount,
    userCount,
    openCount,
    soldOutCount,
  ] = await Promise.all([
    Crop.countDocuments({}),
    Batch.countDocuments({}),
    Order.countDocuments({}),
    Payment.countDocuments({}),
    database.collection("user").countDocuments({}),
    Batch.countDocuments({ status: "open", availableKg: { $gt: 0 } }),
    Batch.countDocuments({ status: "open", availableKg: 0 }),
  ]);

  console.log("\nSeed complete!");
  console.log(
    `Users: ${userCount} | Crops: ${cropCount} | Batches: ${batchCount} (open with stock: ${openCount}, sold out: ${soldOutCount}) | Orders: ${orderCount} | Payments: ${paymentCount}`
  );
  console.log("\nDemo accounts (from seed env or defaults):");
  console.log(`  Admin:             ${admin.email} / ${adminPassword}`);
  console.log(`  Verified operator: ${operator1.email} / ${operatorPassword}`);
  console.log(`  Verified operator: ${operator2.email} / ${operatorPassword}`);
  console.log(
    `  Pending operator:  ${operator3Email} / ${operatorPassword} (not verified)`
  );
  console.log(`  Buyer:             ${buyer1.email} / ${buyerPassword}`);
  console.log(`  Buyer:             ${buyer2.email} / ${buyerPassword}`);
};

seed()
  .then(async () => {
    await mongoose.disconnect();
    await database.client.close().catch(() => undefined);
    process.exit(0);
  })
  .catch(async (error: unknown) => {
    console.error("Seed failed:", error);
    await mongoose.disconnect().catch(() => undefined);
    await database.client.close().catch(() => undefined);
    process.exit(1);
  });
