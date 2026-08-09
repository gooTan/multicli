import { executeCommand } from './commandExecutor.js';
import { CLI } from '../constants.js';
import { ToolExecutionContext } from '../execution.js';

export async function executeCodexCLI(
  prompt: string,
  model: string,
  sandbox?: string,
  approvalPolicy?: string,
  context?: ToolExecutionContext,
  reasoningEffort?: string,
): Promise<string> {
  const args: string[] = [
    CLI.SUBCOMMANDS.EXEC, prompt,
    CLI.CODEX_FLAGS.FULL_AUTO,
    CLI.CODEX_FLAGS.SKIP_GIT_CHECK,
    CLI.CODEX_FLAGS.COLOR, "never",
    CLI.CODEX_FLAGS.MODEL, model,
  ];

  if (reasoningEffort) {
    args.push('-c', `model_reasoning_effort="${reasoningEffort}"`);
  }

  if (sandbox) {
    args.push(CLI.CODEX_FLAGS.SANDBOX, sandbox);
  }

  if (approvalPolicy) {
    args.push(CLI.CODEX_FLAGS.APPROVAL, approvalPolicy);
  }

  return executeCommand(CLI.COMMANDS.CODEX, args, context);
}
