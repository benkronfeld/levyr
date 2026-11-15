import { z } from "zod";

/**
 * Login form schema shared by the client form and the sign-in Server Action.
 *
 * The email is trimmed before validation so pasted addresses with surrounding
 * whitespace still sign in; the password is bounded but never trimmed.
 */
export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .transform((value) => value.toLowerCase())
    .pipe(z.email("Enter a valid email address.").max(320)),
  password: z
    .string()
    .min(1, "Enter your password.")
    .max(1024, "Password is too long."),
});

export type LoginInput = z.infer<typeof loginSchema>;

/** State returned to the login form by the sign-in Server Action. */
export type LoginState = { error: string | null };
