export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.VERCEL) {
    const { synchronize } = await import("./lib/service");
    const state = globalThis as unknown as {
      sokoniTimer?: ReturnType<typeof setInterval>;
    };
    if (!state.sokoniTimer) {
      state.sokoniTimer = setInterval(
        () =>
          synchronize().catch(() =>
            console.error(
              JSON.stringify({
                level: "error",
                event: "synchronization_failed",
              }),
            ),
          ),
        15000,
      );
      state.sokoniTimer.unref();
    }
  }
}
