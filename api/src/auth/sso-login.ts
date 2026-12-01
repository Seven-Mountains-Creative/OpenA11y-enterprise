import { prisma, Role } from "@global-wcag/database";
import type { SsoProfile } from "./sso-providers.js";

/**
 * Invitation-only SSO: user must already exist, or have a pending invitation for the email.
 * Links AuthAccount and returns the User.
 */
export async function loginOrLinkSsoProfile(profile: SsoProfile) {
  const email = profile.email.trim().toLowerCase();

  const existingAccount = await prisma.authAccount.findUnique({
    where: {
      provider_providerAccountId: {
        provider: profile.provider,
        providerAccountId: profile.providerAccountId,
      },
    },
    include: { user: true },
  });
  if (existingAccount?.user) {
    if (!existingAccount.user.isActive) {
      throw new Error("Account disabled");
    }
    return existingAccount.user;
  }

  let user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    const invitation = await prisma.invitation.findFirst({
      where: {
        email,
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!invitation) {
      throw new Error(
        "No account or pending invitation for this email. OpenA11y is invitation-only."
      );
    }
    user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          name: profile.name,
          role: invitation.role,
          emailVerified: profile.emailVerified ? new Date() : null,
          passwordHash: null,
        },
      });
      await tx.invitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      });
      return created;
    });
  } else if (!user.isActive) {
    throw new Error("Account disabled");
  } else if (profile.emailVerified && !user.emailVerified) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: new Date(), name: user.name ?? profile.name },
    });
  }

  await prisma.authAccount.upsert({
    where: {
      provider_providerAccountId: {
        provider: profile.provider,
        providerAccountId: profile.providerAccountId,
      },
    },
    create: {
      userId: user.id,
      provider: profile.provider,
      providerAccountId: profile.providerAccountId,
    },
    update: { userId: user.id },
  });

  return user;
}

export type { Role };
