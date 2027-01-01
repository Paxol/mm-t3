import { z } from "zod";
import { generateApiKey } from "@paxol/auth";

import { browserSessionProcedure, createTRPCRouter } from "../trpc";

const DAY_MS = 24 * 60 * 60 * 1000;

export const apiKeysRouter = createTRPCRouter({
  get: browserSessionProcedure.query(async ({ ctx }) => {
    return await ctx.prisma.apiKey.findMany({
      where: { userId: ctx.session.user.id },
      // Never select the token: older keys are stored as plain text
      select: { id: true, name: true, expires: true },
      orderBy: [{ expires: "desc" }, { id: "asc" }],
    });
  }),

  add: browserSessionProcedure
    .input(
      z.object({
        name: z.string().trim().min(1).max(50),
        expiresInDays: z.number().int().min(1).max(365),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { token, hash } = generateApiKey();

      await ctx.prisma.apiKey.create({
        data: {
          token: hash,
          name: input.name,
          expires: new Date(Date.now() + input.expiresInDays * DAY_MS),
          userId: ctx.session.user.id,
        },
      });

      // This is the only time the plain key is available
      return { token };
    }),

  delete: browserSessionProcedure
    .input(z.string().min(1))
    .mutation(async ({ ctx, input }) => {
      await ctx.prisma.apiKey.deleteMany({
        where: { id: input, userId: ctx.session.user.id },
      });
    }),
});
