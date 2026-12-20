export const ROLES = ["user", "operator", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const CROP_CATEGORIES = [
  "Fruit",
  "Vegetable",
  "Rice & Grain",
  "Fish",
  "Honey & Dairy",
  "Spice",
] as const;
export type CropCategory = (typeof CROP_CATEGORIES)[number];

export const BATCH_STATUSES = [
  "open",
  "dispatched",
  "delivered",
  "cancelled",
] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "dispatched",
  "delivered",
  "failed",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ["unpaid", "paid", "refund_pending"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_RECORD_STATUSES = [
  "VALID",
  "FAILED",
  "CANCELLED",
] as const;
export type PaymentRecordStatus = (typeof PAYMENT_RECORD_STATUSES)[number];

/** All 64 districts of Bangladesh, grouped by division. */
export const DISTRICTS = [
  // Dhaka
  "Dhaka",
  "Gazipur",
  "Kishoreganj",
  "Manikganj",
  "Munshiganj",
  "Narayanganj",
  "Narsingdi",
  "Tangail",
  "Faridpur",
  "Gopalganj",
  "Madaripur",
  "Rajbari",
  "Shariatpur",
  // Chattogram
  "Chattogram",
  "Cox's Bazar",
  "Cumilla",
  "Brahmanbaria",
  "Chandpur",
  "Feni",
  "Lakshmipur",
  "Noakhali",
  "Khagrachhari",
  "Rangamati",
  "Bandarban",
  // Rajshahi
  "Rajshahi",
  "Bogura",
  "Joypurhat",
  "Naogaon",
  "Natore",
  "Chapainawabganj",
  "Pabna",
  "Sirajganj",
  // Khulna
  "Khulna",
  "Bagerhat",
  "Chuadanga",
  "Jashore",
  "Jhenaidah",
  "Kushtia",
  "Magura",
  "Meherpur",
  "Narail",
  "Satkhira",
  // Barishal
  "Barishal",
  "Barguna",
  "Bhola",
  "Jhalokati",
  "Patuakhali",
  "Pirojpur",
  // Sylhet
  "Sylhet",
  "Habiganj",
  "Moulvibazar",
  "Sunamganj",
  // Rangpur
  "Rangpur",
  "Dinajpur",
  "Gaibandha",
  "Kurigram",
  "Lalmonirhat",
  "Nilphamari",
  "Panchagarh",
  "Thakurgaon",
  // Mymensingh
  "Mymensingh",
  "Jamalpur",
  "Netrokona",
  "Sherpur",
] as const;
export type District = (typeof DISTRICTS)[number];

export const BATCH_SORTS = ["price-asc", "price-desc", "harvest-asc", "newest"] as const;
export type BatchSort = (typeof BATCH_SORTS)[number];
