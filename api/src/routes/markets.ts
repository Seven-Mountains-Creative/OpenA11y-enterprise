import { Router } from "express";
import { prisma } from "@global-wcag/database";
import { z } from "zod";
import type { ApiConfig } from "../config.js";
import { requirePermission } from "../middleware/auth.js";

const marketSchema = z.object({
  name: z.string().min(1).max(120),
  code: z.string().max(32).optional().nullable(),
});

const assignSchema = z.object({
  userId: z.string().min(1),
  marketIds: z.array(z.string().min(1)).max(50),
});

export function marketRoutes(cfg: ApiConfig): Router {
  const router = Router();

  router.get("/", requirePermission("user:manage", cfg), async (_req, res) => {
    const markets = await prisma.market.findMany({
      orderBy: { name: "asc" },
      include: {
        members: {
          include: { user: { select: { id: true, email: true, name: true, role: true } } },
        },
        _count: { select: { prospects: true, websites: true } },
      },
    });
    res.json({ markets });
  });

  // Sales managers need market list for assignment UX
  router.get("/options", requirePermission("sales:prospect", cfg), async (_req, res) => {
    const markets = await prisma.market.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    });
    res.json({ markets });
  });

  router.post("/", requirePermission("user:manage", cfg), async (req, res) => {
    const parsed = marketSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid market", details: parsed.error.flatten() });
      return;
    }
    const market = await prisma.market.create({
      data: {
        name: parsed.data.name,
        code: parsed.data.code || null,
      },
    });
    res.status(201).json({ market });
  });

  router.put("/assign", requirePermission("user:manage", cfg), async (req, res) => {
    const parsed = assignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid assignment", details: parsed.error.flatten() });
      return;
    }
    const user = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    await prisma.$transaction(async (tx) => {
      await tx.userMarket.deleteMany({ where: { userId: user.id } });
      if (parsed.data.marketIds.length) {
        await tx.userMarket.createMany({
          data: parsed.data.marketIds.map((marketId) => ({ userId: user.id, marketId })),
          skipDuplicates: true,
        });
      }
    });
    const markets = await prisma.userMarket.findMany({
      where: { userId: user.id },
      include: { market: true },
    });
    res.json({ userId: user.id, markets: markets.map((m) => m.market) });
  });

  router.get("/users", requirePermission("user:manage", cfg), async (_req, res) => {
    const users = await prisma.user.findMany({
      where: { isActive: true },
      orderBy: { email: "asc" },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        markets: { include: { market: { select: { id: true, name: true, code: true } } } },
      },
    });
    res.json({
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
        markets: u.markets.map((m) => m.market),
      })),
    });
  });

  return router;
}
