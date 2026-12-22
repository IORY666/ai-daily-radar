import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";

type CliCommand =
  | { name: "collect"; demo: boolean }
  | { name: "digest"; force: boolean }
  | { name: "push"; target: string }
  | { name: "all" };

class CliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliError";
  }
}

async function loadEnvironment() {
  // dotenv/config loads .env. Keep its banner quiet so stdout stays valid JSON.
  process.env.DOTENV_CONFIG_QUIET = "true";
  await import("dotenv/config");

  const localEnvPath = resolve(process.cwd(), ".env.local");
  if (existsSync(localEnvPath)) {
    loadDotenv({ path: localEnvPath, override: true, quiet: true });
  }
}

function parseArgs(argv: string[]): CliCommand {
  const [name, ...args] = argv;
  if (!name) {
    throw new CliError("用法: tsx scripts/run-pipeline.ts <collect [--demo] | digest [--force] | push <digestId|--latest> | all>");
  }

  if (name === "collect") {
    if (args.length > 1 || (args.length === 1 && args[0] !== "--demo")) {
      throw new CliError("collect 仅支持可选的 --demo 参数");
    }
    return { name: "collect", demo: args[0] === "--demo" };
  }

  if (name === "digest") {
    if (args.length > 1 || (args.length === 1 && args[0] !== "--force")) {
      throw new CliError("digest 仅支持可选的 --force 参数");
    }
    return { name: "digest", force: args[0] === "--force" };
  }

  if (name === "push") {
    if (args.length !== 1 || !args[0] || (args[0].startsWith("--") && args[0] !== "--latest")) {
      throw new CliError("用法: push <digestId> 或 push --latest");
    }
    return { name: "push", target: args[0] };
  }

  if (name === "all") {
    if (args.length > 0) throw new CliError("all 不接受额外参数");
    return { name: "all" };
  }

  throw new CliError(`未知命令: ${name}`);
}

async function loadPipeline() {
  const [db, collect, digest, push] = await Promise.all([
    import("../lib/db"),
    import("../lib/pipeline/collect"),
    import("../lib/pipeline/digest"),
    import("../lib/pipeline/push"),
  ]);
  return {
    prisma: db.prisma,
    runCollection: collect.runCollection,
    runDigestGeneration: digest.runDigestGeneration,
    deliverDigest: push.deliverDigest,
  };
}

type Pipeline = Awaited<ReturnType<typeof loadPipeline>>;

async function latestDigestId(pipeline: Pipeline) {
  const latest = await pipeline.prisma.dailyDigest.findFirst({
    orderBy: [{ generatedAt: "desc" }, { createdAt: "desc" }],
    select: { id: true },
  });
  if (!latest) throw new CliError("没有可推送的日报");
  return latest.id;
}

async function resolvePushTarget(pipeline: Pipeline, target: string) {
  if (target === "--latest") return latestDigestId(pipeline);
  const digest = await pipeline.prisma.dailyDigest.findUnique({ where: { id: target }, select: { id: true } });
  if (!digest) throw new CliError("未找到指定的日报");
  return digest.id;
}

async function execute(command: CliCommand, pipeline: Pipeline) {
  if (command.name === "collect") {
    return pipeline.runCollection(command.demo ? { demo: true, force: true } : { force: true });
  }

  if (command.name === "digest") {
    return pipeline.runDigestGeneration(command.force ? { force: true } : {});
  }

  if (command.name === "push") {
    const digestId = await resolvePushTarget(pipeline, command.target);
    const delivered = await pipeline.deliverDigest(digestId);
    return { digestId, delivered };
  }

  const collect = await pipeline.runCollection({ force: true });
  const digest = await pipeline.runDigestGeneration({ force: true });
  const digestId = await latestDigestId(pipeline);
  const delivered = await pipeline.deliverDigest(digestId);
  return { collect, digest, push: { digestId, delivered } };
}

async function main() {
  await loadEnvironment();
  let prismaClient: { $disconnect: () => Promise<void> } | null = null;

  try {
    const command = parseArgs(process.argv.slice(2));
    const pipeline = await loadPipeline();
    prismaClient = pipeline.prisma;
    const summary = await execute(command, pipeline);
    console.log(JSON.stringify(summary, null, 2));
  } catch (error) {
    const message = error instanceof CliError ? error.message : "Pipeline 执行失败";
    console.error(JSON.stringify({ ok: false, error: message }, null, 2));
    process.exitCode = 1;
  } finally {
    if (prismaClient) {
      await prismaClient.$disconnect().catch(() => undefined);
    }
  }
}

void main();