import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db/client";
import { comparePassword } from "../auth/password";
import { signToken } from "../auth/jwt";
import { asyncHandler } from "../middleware/asyncHandler";
import { authenticate } from "../middleware/auth";
import { validate } from "../middleware/validate";

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().min(1, "email is required"),
  password: z.string().min(1, "password is required"),
});

const TOKEN_COOKIE_MAX_AGE_MS = 8 * 60 * 60 * 1000;

// "lax" (the default) is right when the frontend and this API share a site, as in local
// dev. A hosted deployment where the frontend lives on a different site (e.g. GitHub
// Pages calling an API on another domain) needs COOKIE_SAMESITE=none, which browsers
// only accept together with Secure. Set/clear must use identical attributes, or a
// cross-site logout's clearing Set-Cookie is ignored.
const rawSameSite = process.env.COOKIE_SAMESITE;
const COOKIE_SAMESITE: "lax" | "strict" | "none" =
  rawSameSite === "none" || rawSameSite === "strict" ? rawSameSite : "lax";

const COOKIE_BASE_OPTIONS = {
  httpOnly: true,
  sameSite: COOKIE_SAMESITE,
  secure: COOKIE_SAMESITE === "none" || process.env.NODE_ENV === "production",
  path: "/",
};

function setTokenCookie(res: import("express").Response, token: string) {
  res.cookie("token", token, { ...COOKIE_BASE_OPTIONS, maxAge: TOKEN_COOKIE_MAX_AGE_MS });
}

authRouter.post(
  "/login",
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await comparePassword(password, user.passwordHash))) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = signToken({ userId: user.id, email: user.email, role: user.role });
    setTokenCookie(res, token);
    res.json({
      token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  })
);

authRouter.post("/logout", (_req, res) => {
  res.clearCookie("token", COOKIE_BASE_OPTIONS);
  res.status(204).end();
});

authRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json({ id: user.id, email: user.email, name: user.name, role: user.role });
  })
);
