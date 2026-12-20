export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  role: "user" | "operator" | "admin";
  phone?: string;
  district?: string;
  address?: string;
  farmName?: string;
  isVerified: boolean;
}
