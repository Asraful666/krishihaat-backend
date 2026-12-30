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

// Keep the Express request augmentation in this imported module (rather than a
// standalone ambient .d.ts file) so every build pipeline that starts type-checking
// from the app entrypoint picks it up, including Vercel's Node builder.
declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
