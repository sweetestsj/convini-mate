export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startBriefingPregenScheduler } = await import("./lib/pregen-scheduler");
    startBriefingPregenScheduler();
  }
}
