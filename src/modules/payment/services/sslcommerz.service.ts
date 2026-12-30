import { ApiError } from "../../../utils/http.js";

interface SslCommerzConfig {
  storeId: string;
  storePassword: string;
  baseUrl: string;
}

export interface InitiatePaymentInput {
  orderId: string;
  batchId: string;
  tranId: string;
  totalAmount: number;
  productName: string;
  productCategory: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  address: string;
  district: string;
}

export interface SslCommerzValidationResponse {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string | number;
  currency?: string;
  card_type?: string;
  card_brand?: string;
  bank_tran_id?: string;
  error?: string;
  failedreason?: string;
  [key: string]: unknown;
}

const getConfig = (): SslCommerzConfig => {
  const storeId = process.env.SSLCOMMERZ_STORE_ID?.trim();
  const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD?.trim();

  if (!storeId || !storePassword) {
    throw new ApiError(
      503,
      "Online payment is not configured yet. Please add SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD to the backend environment."
    );
  }

  // Preferred flag is SSLCOMMERZ_IS_LIVE ("true" => live, otherwise sandbox).
  // SSLCOMMERZ_IS_SANDBOX=false is also honored for backwards compatibility.
  const isLive =
    process.env.SSLCOMMERZ_IS_LIVE?.trim().toLowerCase() === "true" ||
    process.env.SSLCOMMERZ_IS_SANDBOX?.trim().toLowerCase() === "false";
  const baseUrl = isLive
    ? "https://securepay.sslcommerz.com"
    : "https://sandbox.sslcommerz.com";

  return { storeId, storePassword, baseUrl };
};

export const assertPaymentConfigured = (): void => {
  getConfig();
};

export const backendBaseUrl = (): string =>
  (
    process.env.BACKEND_URL ||
    process.env.BETTER_AUTH_URL ||
    `http://localhost:${process.env.PORT || 5000}`
  ).replace(/\/+$/, "");

export const frontendBaseUrl = (): string =>
  (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/+$/, "");

export const initiateSslCommerzPayment = async (
  input: InitiatePaymentInput
): Promise<{ gatewayUrl: string }> => {
  const { storeId, storePassword, baseUrl } = getConfig();
  const backend = backendBaseUrl();

  const payload = new URLSearchParams({
    store_id: storeId,
    store_passwd: storePassword,
    total_amount: input.totalAmount.toFixed(2),
    currency: "BDT",
    tran_id: input.tranId,
    success_url: `${backend}/api/payments/success`,
    fail_url: `${backend}/api/payments/fail`,
    cancel_url: `${backend}/api/payments/cancel`,
    cus_name: input.buyerName.slice(0, 100),
    cus_email: input.buyerEmail,
    cus_add1: input.address.slice(0, 200),
    cus_add2: "",
    cus_city: input.district,
    cus_state: input.district,
    cus_postcode: "1000",
    cus_country: "Bangladesh",
    cus_phone: input.buyerPhone,
    cus_fax: "",
    ship_name: input.buyerName.slice(0, 100),
    ship_add1: input.address.slice(0, 200),
    ship_add2: "",
    ship_city: input.district,
    ship_state: input.district,
    ship_postcode: "1000",
    ship_country: "Bangladesh",
    multi_card_name: "",
    num_of_item: "1",
    product_name: input.productName.slice(0, 250),
    product_category: input.productCategory.slice(0, 100),
    product_profile: "general",
    value_a: input.orderId,
    value_b: input.batchId,
  });

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: payload.toString(),
    });
  } catch {
    throw new ApiError(
      502,
      "Could not reach the payment gateway. Please try again."
    );
  }

  if (!response.ok) {
    throw new ApiError(
      502,
      "The payment gateway returned an unexpected response. Please try again."
    );
  }

  const data = (await response.json().catch(() => null)) as {
    status?: string;
    GatewayPageURL?: string;
    failedreason?: string;
  } | null;

  if (
    !data ||
    data.status !== "SUCCESS" ||
    typeof data.GatewayPageURL !== "string" ||
    !data.GatewayPageURL
  ) {
    throw new ApiError(
      502,
      data?.failedreason ||
        "The payment gateway could not start this transaction. Please try again."
    );
  }

  return { gatewayUrl: data.GatewayPageURL };
};

export const validateSslCommerzPayment = async (
  valId: string
): Promise<SslCommerzValidationResponse> => {
  const { storeId, storePassword, baseUrl } = getConfig();

  const url = new URL(`${baseUrl}/validator/api/validationserverAPI.php`);
  url.searchParams.set("val_id", valId);
  url.searchParams.set("store_id", storeId);
  url.searchParams.set("store_passwd", storePassword);
  url.searchParams.set("format", "json");

  let response: Response;
  try {
    response = await fetch(url.toString(), { method: "GET" });
  } catch {
    throw new ApiError(
      502,
      "Could not reach the payment gateway to validate this payment."
    );
  }

  if (!response.ok) {
    throw new ApiError(
      502,
      "The payment gateway could not validate this payment."
    );
  }

  const text = await response.text();
  let parsed: SslCommerzValidationResponse | null = null;
  try {
    parsed = JSON.parse(text) as SslCommerzValidationResponse;
  } catch {
    // Sandbox occasionally returns a PHP warning followed by JSON.
    const start = text.indexOf("{");
    if (start >= 0) {
      try {
        parsed = JSON.parse(text.slice(start)) as SslCommerzValidationResponse;
      } catch {
        parsed = null;
      }
    }
  }

  if (!parsed) {
    throw new ApiError(
      502,
      "The payment gateway returned an invalid validation response."
    );
  }

  return parsed;
};
