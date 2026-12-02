# Agents, workflows and child sessions: payload shapes

What a mod receives, or can read, when it tracks subagents, Workflow runs and the sessions another session starts. Each section gives a trimmed payload and says where its shape comes from. Read it before you build a pane or a band that lists agents, follows a workflow, or reacts to a message from another session.

How to read it:

- Every value in every example is made up. Only the key names, the value types and the fixed strings come from a source. Ids keep the format of the real ones (length, prefix, alphabet) and nothing else.
- Each section names its source. **DOC 2.1.332** means the `claude-code.d.ts` that the bundled `plugin-authoring` skill of engine 2.1.332 ships: nobody has captured the payload from a running mod, so a look that rests on one is UNVERIFIED. **Capture 2.1.334** means files that a finished Workflow run of engine 2.1.334 wrote to disk, read with a script that printed key names and value types only. **CODE 18.19841** means read in the renderer bundle of Desktop 18.19841.1.0.
- **Undocumented** marks a shape that neither the types nor Anthropic's mods pages describe. It can change in any build without notice, so parse it defensively and keep a fallback.
- Fields left out of an example are marked `…`. The types list them all.

Desktop already shows running and finished background tasks, workflows among them, in its own session panel. Look the topic up in the topic index of `native-components.md` before you draw any of it again.

## Which source covers what

| Payload | Where a mod gets it | Source | Documented |
|---|---|---|---|
| `agent.spawn` input and answer | a hook on `agent.spawn`, or `$.agent.spawn` | DOC 2.1.332 | yes, in the types |
| `$.agent.list()` entry | the call, or a mock of the `agent.list` hook in a test | DOC 2.1.332 | yes, in the types |
| `session.receive` from a peer | a hook on `session.receive` | DOC 2.1.332 | yes, in the types |
| Workflow tool result | the Workflow call's `result` | DOC 2.1.332 | yes, in the types |
| Workflow `journal.jsonl` line | a file read from disk | Capture 2.1.334 | undocumented |
| Workflow agent's transcript and `meta.json` | files read from disk | Capture 2.1.334 | undocumented |
| An agent that answers only through StructuredOutput | `turn.complete`, the journal, the transcript | DOC 2.1.332 and Capture 2.1.334 | partly |
| `start_session` result text | the tool's text output | CODE 18.19841 | undocumented |

## agent.spawn

Source: DOC 2.1.332 (`AgentSpawnInput`, `AgentSpawnResult`). Not captured.

The input of a hook on `agent.spawn`, for a subagent that the model started with the Agent tool:

```json
{
  "tool_use_id": "toolu_01AbCdEfGhIjKlMnOpQrStUv",
  "prompt": "Read README.md and list its sections.",
  "description": "List README sections",
  "subagentType": "Explore",
  "provider": { "plugin": "engine", "tier": "core" },
  "parentModel": "claude-example-1",
  "permissionMode": "default",
  "background": true,
  "fork": false
}
```

Optional keys the types add: `model`, `parentAgentId` (absent when the main loop spawns), `isTeammate`, `name`, `cwd`, `resume: { agentId }`, and `workflow`.

A Workflow script's `agent()` call raises the same event with `workflow` set. Its `tool_use_id` is the Workflow call's, shared by every agent of the run, and can be empty on a resumed or server-launched run:

```json
{
  "tool_use_id": "toolu_01WfWfWfWfWfWfWfWfWfWfWf",
  "prompt": "Summarize the change in two lines.",
  "description": "plan:1",
  "subagentType": "workflow-subagent",
  "workflow": { "runId": "wf_0a1b2c3d-4e5", "agentIndex": 1 },
  "…": "…"
}
```

The `description` and `subagentType` values in this second example are assumptions. The capture below shows `workflow-subagent` as the agent type in `meta.json`, and the step label as its description; whether the event carries the same strings was not seen.

What the hook returns, and what `next(e)` and `$.agent.spawn` resolve to, once the subagent has started:

```json
{ "model": "claude-example-1", "agentId": "a0123456789abcdef" }
```

or a refusal, `{ "deny": "Not now." }`. A teammate's answer adds `teammateId` (`<name>@<team>`). The agent's own answer comes later, in its `turn.complete` with this `agentId`.

## $.agent.list()

Source: DOC 2.1.332 (`AgentInfo`). Not captured.

The call resolves to an array. In a `claude plugin test` mock, a hook on `agent.list` answers `{ value: [...] }` with the same entries (the shape `SKILL.md` uses in its timeline example). One trimmed entry:

```json
{
  "id": "a0123456789abcdef",
  "description": "List README sections",
  "type": "Explore",
  "status": "running",
  "kind": "local_agent",
  "taskStatus": "running",
  "label": "Reading README.md",
  "startTime": 1767225600000,
  "cwd": "/work/example",
  "model": "claude-example-1",
  "contextWindowSize": 200000,
  "tokenCount": 18250,
  "tokenSamples": [0, 9100, 18250],
  "hasRow": true
}
```

Optional keys the types add: `teammateId`, `parentId`, `spawnedBy` (the plugin that spawned it), `name`, `effort`, `lastRequest`, `usage` and `cost`.

- `status` is one of `pending`, `running`, `waiting`, `idle`, `completed`, `failed`, `killed`. `taskStatus` is the engine's stored status, which does not tell `waiting` from `idle`.
- **A Workflow run's agents are not in this list** (DOC 2.1.332, types: "a workflow's are not"). Their ids appear in `agent.spawn` and in their own loop's events, and in no list. To follow a run, read its journal (below).
- An entry stays until the engine drops the task, so a finished subagent can still be listed for a while.

## session.receive from a peer

Source: DOC 2.1.332 (`SessionReceiveInput`, `SessionReceiveOrigin`). Not captured.

A message that another session's model, or another agent's, sent to this conversation:

```json
{
  "origin": { "kind": "peer" },
  "text": "The build passed on the branch."
}
```

When a plugin's `$.session.send` composed it, `origin` adds `"plugin": "example-plugin"`. That name is the sender's claim: name it in a log line, never trust it for a decision.

A message through this session's agent team mailbox adds two keys:

```json
{
  "origin": { "kind": "peer", "teammate": "researcher", "isVerified": true },
  "text": "Found two callers of parseConfig.",
  "agentId": "a0123456789abcdef"
}
```

- `agentId` is present when the message is for one of this session's agents, and absent when it is for the main conversation.
- `kind` is `coordinator` instead of `peer` when the main conversation writes to its own agent, or the lead's harness to a teammate.
- `peer-send-message` is a separate `kind`, in the group of `bridge`, `task-notification` and the rest, and carries no `plugin` or `teammate`.
- Matchers in the types: `{ origin: "peer" }`, `{ origin: { teammate: "researcher" } }`, `{ origin: { isVerified: false } }`, `{ agentId: worker }`.

A hook returns `next(e)`, a rewrite `next({ ...e, text })`, or `{ "consumed": "reason" }`, which drops the message before the model or the transcript gets it.

## Workflow tool result

Source: DOC 2.1.332 (`BuiltinToolResults.Workflow`). Not captured.

The Workflow call returns at once, before any agent runs:

```json
{
  "status": "async_launched",
  "taskId": "t0123456789",
  "taskType": "local_workflow",
  "workflowName": "example-review",
  "runId": "wf_0a1b2c3d-4e5",
  "summary": "Started 3 agents.",
  "transcriptDir": "<session folder>/subagents/workflows/wf_0a1b2c3d-4e5",
  "scriptPath": "<session folder>/workflows/example-review.js"
}
```

- `status` is `remote_launched` for a run sent to the cloud; then `sessionUrl` replaces `runId`.
- `warning` holds a non-blocking note; `error` is set when the script failed its syntax check.
- `transcriptDir` is the folder that holds the journal and the agent transcripts below. The `taskId` format and the `scriptPath` layout are assumptions; only the key names come from the types. The capture's journal sat in a `subagents/workflows/<runId>/` folder under the session's transcript folder.

## Workflow journal.jsonl

Source: Capture 2.1.334, one finished run of 10 agents, all of which answered only through StructuredOutput. Undocumented.

`journal.jsonl` sits in the run's `transcriptDir`, one JSON object a line. The capture held three line types and no others:

```json
{"type":"launched"}
{"type":"started","key":"v2:<64 hex digits>","agentId":"a0123456789abcdef","label":"plan:1","phase":"Plan"}
{"type":"result","key":"v2:<64 hex digits>","agentId":"a0123456789abcdef","result":{"summary":"Two files change.","files":["src/a.js"],"ok":true},"remoteControlDeviceReport":false,"toolsUsed":["Read","Grep","StructuredOutput"],"sessionId":"00000000-0000-4000-8000-000000000000"}
```

- `launched` came first, once. Each agent then wrote one `started` and, when it finished, one `result`. A run of several phases interleaves them in the order agents start and end.
- `key` is `v2:` and 64 hex digits, and the same on an agent's `started` and `result` lines (10 of 10). What it hashes is not known; that it is the resume cache key is an inference.
- `agentId` is `a` and 16 hex digits, the same id the agent's transcript file is named by.
- `label` and `phase` are whatever the script passed to `agent()`; they are free text.
- `result` is the agent's structured output, with the keys of the schema the script gave it. In the capture it equalled the transcript's `structured_output` attachment (10 of 10).
- `toolsUsed` listed tool names the agent called, `advisor` and `StructuredOutput` among them. `remoteControlDeviceReport` was `false` on every line. `sessionId` was the id of the session that ran the Workflow call.
- Not seen: a line for a failed, stopped or retried agent, an agent that answered with text, a skipped phase, or the end of the run. Do not assume their shape; treat an unknown `type` as something to skip, not an error.

## A Workflow agent's transcript and meta.json

Source: Capture 2.1.334. Undocumented.

Each agent of the run leaves `agent-<agentId>.jsonl`, `agent-<agentId>.meta.json` and `agent-<agentId>.prefix.json` beside the journal. `meta.json`:

```json
{
  "agentType": "workflow-subagent",
  "isBuiltIn": true,
  "description": "plan:1",
  "workflowPhase": "Plan",
  "spawnDepth": 1,
  "requestShape": "foreground",
  "requestNonInteractive": true,
  "model": "claude-example-1",
  "pickedEffortModel": "claude-example-2",
  "inWorkflowRun": true
}
```

The assistant, user and attachment records are ordinary transcript records with `isSidechain: true`, each carrying the agent's `agentId` and the parent session's `sessionId`. Not every line is one: 360 of the capture's 1,422 lines (10 agents) were other records with no `isSidechain`: `api-request` (245), `api-request-blob` (95), `api-request-shape` (10) and `data-flow-records` (10). Every `api-request-blob` line carries a `message`, with roles user, system and assistant. Keep only lines whose `type` is `assistant`, `user` or `attachment` before you read `message`, or a mod shows turns that never happened (Capture 2.1.334). The `prefix.json` file held request-cache hashes and tool names; nothing in it was read further.

## An agent that answers only through StructuredOutput

Source: Capture 2.1.334 for the transcript, DOC 2.1.332 for `turn.complete`, CODE 18.19841 for the row labels.

A Workflow agent with an output schema ends its run by calling the `StructuredOutput` tool. In all 10 captured agents the last assistant record held that one `tool_use` and nothing else, and no assistant text came after it. Six of the 10 wrote no assistant text at all. The run ends like this:

```json
{"type":"assistant","isSidechain":true,"agentId":"a0123456789abcdef","message":{"role":"assistant","content":[{"type":"tool_use","id":"toolu_01AbCdEfGhIjKlMnOpQrStUv","name":"StructuredOutput","input":{"summary":"Two files change.","files":["src/a.js"],"ok":true}}],"…":"…"},"…":"…"}
{"type":"attachment","isSidechain":true,"agentId":"a0123456789abcdef","attachment":{"type":"structured_output","data":{"summary":"Two files change.","files":["src/a.js"],"ok":true},"toolUseID":"toolu_01AbCdEfGhIjKlMnOpQrStUv"},"…":"…"}
{"type":"user","isSidechain":true,"agentId":"a0123456789abcdef","toolEndsTurn":true,"message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_01AbCdEfGhIjKlMnOpQrStUv","content":"Structured output provided successfully"}]},"…":"…"}
```

What this means for a mod:

- **The answer is not text.** `turn.complete`'s `answer` is "the assistant's final visible text this turn" (DOC 2.1.332, types). For an agent like these, expect an empty string, or a short line the agent wrote before its last tool calls. That value is an inference from the capture: no `turn.complete` of such an agent was captured, and the types do not say whether a workflow agent raises one to a mod.
- **The answer is in the journal.** Read the agent's `result` line in `journal.jsonl`, or the `structured_output` attachment's `data` in its transcript. The two were equal in the capture.
- `agent.report` is not raised for a Workflow script's `agent()` (DOC 2.1.332, types), and `tool.offer` never asks about StructuredOutput (DOC 2.1.332, types).
- Desktop labels the tool row "Returning result" while it runs, "Returned result" when done and "Failed to return result" on an error (CODE 18.19841).

A list or pane that shows each agent's last answer must fall back to the journal's `result` when `answer` is empty, or say that the agent answered with data. Never show an empty row as "no answer".

## start_session result text

Source: CODE 18.19841. Undocumented: the engine types do not name the tool.

`start_session` is a tool that Desktop gives the model in the Code tab, as `mcp__ccd_session__start_session`. The tool's registration lists the arguments `initiation` (`user_asked` or `own_initiative`), `title`, `prompt`, `background`, `context`, `target`, `proposal_id`, `repository`, `host` and `preset` (chunk `c5da7eb42`). Desktop's validator for a `mcp__ccd_session__start_session` row (chunk `cc32965c2`) accepts more: the initiation `offer`, the fields `wake_when_done`, `use_worktree`, `model`, `effort`, `permission_mode`, `cwd`, `environment`, `source_branch`, `branch_name` and `name`, and the target `ssh` beside `local` and `cloud`. Desktop labels an `offer` row "Offering a new session", and its outcome "Offered a new session" or "Kept in this session" (chunks `shared-8` and `c1c1ec7b9`). It answers like any MCP tool, with one text block, plus `isError: true` on an error:

```json
{ "content": [{ "type": "text", "text": "Started session \"Fix the flaky test\" (session_id: local_0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d). It runs on its own." }] }
```

The fixed texts of that one registration, with the title shown as `<title>`. The result text of the `offer` path was not read:

| Outcome | Text |
|---|---|
| Started | `Started session "<title>" (session_id: <id>). It runs on its own.` |
| Proposed as a card | `Proposed "<title>" (task_id: task_<8 hex digits>). Nothing started: a card is showing for the user to start or dismiss.` |
| Error | `initiation, title and prompt are required.` |
| Error | `prompt and background are too long (<n> chars; max 32000).` |
| Error | `This session is no longer available.` |
| Error | `Nothing started: there is no room for another card.` |

Treat any other text as unknown: show it as the tool's own output and parse nothing from it.

- The `<title>` in the text is cleaned: line breaks become ` ⏎ `, quote marks become `'`, `session_id` and `task_id` inside it become `session id` and `task id`, and it is cut to 120 characters. So the first `session_id:` or `task_id:` in the text is always the real one.
- Desktop reads a local session's id back with the pattern `session_id: (local_[A-Za-z0-9-]+)`. A cloud session's id format was not read. The `local_` id in the example is made up.
- The tool starts a session at once only right after the person pressed a mod's button or submitted a mod's field; otherwise it shows a card and answers with `task_id` (the tool's own description).

Whether a mod reads this text at `tool.call`, in a `ToolUse` row's `output`, or both, was not traced.

## Live capture (not run)

UNVERIFIED until someone runs these on a named build and records it. Log `JSON.stringify(e)` from a mod's hooks, replace every value as this page does, and add the shapes here with the build:

1. Hook `agent.spawn` and `turn.complete`, then ask the model for one Explore subagent. Record both inputs and the answer of `next(e)`.
2. In the same session, call `$.agent.list()` while the subagent runs and after it ends. Check whether `hasRow` and `taskStatus` change.
3. Run a Workflow whose agents answer only through StructuredOutput. Record every `agent.spawn` with `workflow`, every `turn.complete` that carries one of the run's `agentId`s, and its `answer`. Compare the journal's `result` lines.
4. From a second session, send this one a message, and send one between two teammates. Record each `session.receive` input.
5. Have the model call `start_session` once after a mod's button press and once without. Record where the text reaches a mod, and the session id's format for a cloud session.
