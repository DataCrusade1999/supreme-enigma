export default {
  index(ctx: { body: unknown }) {
    ctx.body = { build: process.env.BUILD_KEY ?? null };
  },
};
