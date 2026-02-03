# Onboarding Guide for Senior Engineers

Welcome to **Actual Budget** - a local-first personal finance application. This guide will get you productive quickly.

## What is Actual?

Actual is an **envelope-based budgeting tool** - think of it as an open-source, privacy-focused alternative to YNAB or Mint. The key architectural decision is **local-first**: all data lives on your device by default, with optional sync.

**Deployment options:**
- Web browser (PWA)
- Desktop app (Electron for Windows/Mac/Linux)
- Self-hosted Docker containers
- Cloud hosting (PikaPods, Fly.io)

---

## Project Architecture Overview

### Monorepo Structure (Yarn 4 Workspaces)

```
actual/
├── packages/
│   ├── loot-core/           # Core business logic (platform-agnostic)
│   ├── desktop-client/      # React UI (@actual-app/web)
│   ├── desktop-electron/    # Electron wrapper
│   ├── sync-server/         # Express sync server
│   ├── api/                 # Public Node.js API
│   ├── crdt/                # CRDT sync library
│   ├── component-library/   # Shared React components
│   ├── plugins-service/     # Service worker for plugins
│   ├── docs/                # Docusaurus documentation
│   └── eslint-plugin-actual/# Custom ESLint rules
└── lage.config.js           # Task runner (parallel builds/tests)
```

### Package Relationships

```
┌─────────────────────────────────────────────────────────────┐
│                        LOOT-CORE                            │
│  Business logic, database ops, calculations                 │
│  Platform-agnostic - exports for Node AND Browser           │
└──────────────┬─────────────────────────┬────────────────────┘
               │                         │
      ┌────────▼────────┐       ┌────────▼──────────┐
      │  DESKTOP-CLIENT │       │   SYNC-SERVER     │
      │  (React + Vite) │       │   (Express)       │
      │                 │       │                   │
      │  Uses:          │       │  Uses:            │
      │  - Redux Toolkit│       │  - CRDT           │
      │  - CRDT         │       │  - SQLite (native)│
      │  - sql.js(WASM) │       │  - Bank APIs      │
      └─────────────────┘       └───────────────────┘
               │
      ┌────────▼────────┐
      │ DESKTOP-ELECTRON│
      │  (Native wrapper)│
      └─────────────────┘
```

---

## Tech Stack Summary

| Layer | Tech | Notes |
|-------|------|-------|
| Language | TypeScript 5.9 | Strict mode (incrementally enabled) |
| UI | React 19 | Functional components only |
| State | Redux Toolkit | Slices for domain state |
| Routing | React Router 7 | |
| Build | Vite 7 | Browser and service worker |
| Test | Vitest + Playwright | Unit and E2E |
| Linter | OxLint + Oxfmt | Rust-based (fast) |
| Task Runner | Lage | Parallel, cached builds |
| Database | SQLite | better-sqlite3 (Node), sql.js (Browser) |
| Styling | Emotion CSS | CSS-in-JS with theme system |
| i18n | i18next | Custom ESLint rules enforce usage |
| Sync | CRDT + Protobuf | Conflict-free replication |

---

## Data Flow Architecture

### The Mental Model

Actual uses a **message-based architecture** between frontend and backend:

```
Component (React)
    ↓ send('operation-name', params)
Message Queue (IPC / Workers)
    ↓
Handler (loot-core server)
    ↓
Mutator (wraps DB changes)
    ↓
SQLite Database
    ↓
CRDT Message Created
    ↓
sync-event broadcast to all subscribers
    ↓
LiveQuery re-fetches affected tables
    ↓
Component re-renders
```

### State Management: Two-Layer Approach

1. **Redux (UI/Metadata State)**: Loading flags, errors, modals, preferences
2. **LiveQuery (Domain Data)**: Accounts, transactions, categories fetched on-demand

```typescript
// Redux slice for UI state
const accountsSlice = createSlice({
  name: 'account',
  initialState: { isAccountsLoading: false, failedAccounts: {} },
  // ...
});

// LiveQuery for domain data (reactive)
const { data, isLoading } = useQuery(() => q('accounts'));
```

### Query System (AQL - Actual Query Language)

Custom query DSL that compiles to SQL:

```typescript
// Simple query
q('transactions').filter({ account: 'acc-123' }).select('*')

// With joins and calculations
q('transactions')
  .filter({ $or: [{ amount: { $gt: 100 } }, { cleared: false }] })
  .orderBy('-date')
  .limit(50)
```

**Three query types:**
- `liveQuery()` - Reactive, re-runs on data changes
- `pagedQuery()` - Paginated with load-more
- `aqlQuery()` - One-shot execution

### CRDT Sync (Offline-First)

```
Local Change → CRDT Message → messages_crdt table → Protobuf encode
                                      ↓
                              Encrypt (if key set)
                                      ↓
                              POST to /sync endpoint
                                      ↓
                              Server merges with other devices
                                      ↓
                              Response with remote messages
                                      ↓
                              Apply in timestamp order
                                      ↓
                              Broadcast sync-event
```

**Key insight:** Everything works offline. Changes queue locally and sync when connection is available.

---

## Common Patterns

### 1. Component Pattern

```typescript
// packages/desktop-client/src/components/MyComponent.tsx
import { type ReactNode } from 'react';
import { Trans } from 'react-i18next';
import { Button } from '@actual-app/components/button';
import { type AccountEntity } from 'loot-core/types/models';

type MyComponentProps = {
  account: AccountEntity;
  onSave: (id: string) => void;
};

export function MyComponent({ account, onSave }: MyComponentProps) {
  return (
    <div>
      <Trans>Account: {{ name: account.name }}</Trans>
      <Button onPress={() => onSave(account.id)}>
        <Trans>Save</Trans>
      </Button>
    </div>
  );
}
```

### 2. Hook + Provider Pattern

```typescript
// Context + Provider + Hook bundle
const SchedulesContext = createContext<Value | undefined>(undefined);

export function SchedulesProvider({ children }: { children: ReactNode }) {
  const data = useInternalLogic();
  return (
    <SchedulesContext.Provider value={data}>
      {children}
    </SchedulesContext.Provider>
  );
}

export function useCachedSchedules() {
  const context = useContext(SchedulesContext);
  if (!context) {
    throw new Error('useCachedSchedules must be used within SchedulesProvider');
  }
  return context;
}
```

### 3. Backend Communication

```typescript
// Frontend: send a command
import { send } from 'loot-core/platform/client/fetch';

const accountId = await send('account-create', {
  name: 'Checking',
  balance: 5000,
  offBudget: false,
});

// Backend: handler definition (loot-core/src/server/)
handlers['account-create'] = async function({ name, balance, offBudget }) {
  const id = uuid.v4();
  await db.insertAccount({ id, name, offbudget: offBudget ? 1 : 0 });
  return id;
};
```

### 4. Redux Async Thunk

```typescript
// accountsSlice.ts
export const createAccount = createAppAsyncThunk(
  'account/createAccount',
  async ({ name, balance, offBudget }) => {
    const id = await send('account-create', { name, balance, offBudget });
    return id;
  }
);

// Component usage
const dispatch = useDispatch();
await dispatch(createAccount({ name: 'Savings', balance: 0, offBudget: false })).unwrap();
```

### 5. Styling with Emotion

```typescript
import { css } from '@emotion/css';
import { theme } from '@actual-app/components/theme';

const buttonStyle = css({
  backgroundColor: theme.buttonPrimaryBackground,
  color: theme.buttonPrimaryText,
  '&:hover': {
    backgroundColor: theme.buttonPrimaryHover,
  },
});
```

---

## Tech Debt & Tricky Areas

### High-Risk Areas (Proceed with Caution)

| Area | Files | Issue |
|------|-------|-------|
| **Rules Engine** | `RuleEditor.tsx`, `Value.tsx` | 35+ `@ts-expect-error` markers. Complex conditional UI with weak typing. |
| **Sync System** | `loot-core/src/server/sync/` | Core functionality with `@ts-strict-ignore`. Critical path. |
| **Transaction Rules** | `transaction-rules.ts` | Complex rule ranking, field mapping. Poorly typed. |
| **AQL Compiler** | `server/aql/compiler.ts` | Multiple TODOs about state management. Complex SQL generation. |

### Known Hacks (Documented in Code)

1. **Database deletion hack** (`budgetfiles/app.ts:294`):
   ```typescript
   // Opening and closing the database is a hack to enable file deletion
   ```

2. **Client ID storage** (`budgetfiles/app.ts:567`):
   ```typescript
   // TODO: The client id should be stored elsewhere
   ```

3. **Error suppression in cloud storage** - Multiple `.catch(() => {})` patterns

4. **sql.js type mismatch** (`sqlite/index.web.ts:182`):
   ```typescript
   // @ts-expect-error 2nd argument missed in sql.js types
   ```

### TypeScript Migration Status

- `tsconfig.json` has TODO: "enable strict once every file is ts"
- `checkJs: false` - JS files not type-checked
- Many files use `@ts-strict-ignore` at file level
- Gradual migration from JS to TS ongoing (sync-server especially)

### Deprecated APIs

```typescript
// Old (deprecated)
import { runQuery } from '@actual-app/api';  // Use aqlQuery instead
import { useSyncedPrefs } from 'hooks';      // Use useSyncedPref (singular)
```

---

## Tradeoffs to Understand

### 1. Local-First vs. Cloud-First

**Choice:** Local-first with optional sync

**Pros:**
- Privacy by default
- Works offline
- User owns their data

**Cons:**
- More complex sync logic (CRDT)
- Two database implementations (native SQLite + sql.js WASM)
- Conflict resolution complexity

### 2. Monorepo vs. Multi-repo

**Choice:** Yarn workspaces monorepo

**Pros:**
- Shared types across packages
- Atomic changes across frontend/backend
- Single version control history

**Cons:**
- Longer CI times (mitigated by Lage caching)
- Complex build orchestration
- Must understand package boundaries

### 3. Message-Based IPC vs. Direct Function Calls

**Choice:** Handler-based message passing

**Pros:**
- Clean separation of concerns
- Works across Web Workers, Electron IPC, HTTP
- Undo/redo support at message level

**Cons:**
- Indirection makes debugging harder
- All operations are async
- Type safety across message boundary requires discipline

### 4. Custom Query Language (AQL) vs. Raw SQL

**Choice:** Custom query builder

**Pros:**
- Type-safe query construction
- Automatic dependency tracking for LiveQuery
- Abstracts platform differences

**Cons:**
- Learning curve for new developers
- Not all SQL features exposed
- Debugging requires understanding compilation

### 5. Redux + LiveQuery vs. Pure Redux

**Choice:** Hybrid approach

**Pros:**
- Redux for UI state (predictable, devtools)
- LiveQuery for data (reactive, efficient)
- Separation of concerns

**Cons:**
- Two mental models
- Developers need to know which to use when
- State can get out of sync if not careful

---

## Essential Commands

```bash
# Daily workflow
yarn start                 # Start dev server (browser)
yarn typecheck             # Run before committing (always!)
yarn lint:fix              # Auto-fix lint issues
yarn test                  # Run all tests (parallel, cached)

# Development
yarn start:desktop         # Full Electron dev environment
yarn start:server-dev      # Browser + sync server
yarn start:storybook       # Component library

# Testing
yarn e2e                   # Web E2E tests
yarn vrt:docker            # Visual regression (consistent env)
yarn test:debug            # Tests without cache

# Building
yarn build:browser         # Production web build
yarn build:desktop         # Electron app
yarn build:server          # Sync server
```

---

## Critical Files to Know

| Purpose | File |
|---------|------|
| React entry | `packages/desktop-client/src/index.tsx` |
| Core logic entry | `packages/loot-core/src/server/main.ts` |
| Handler registry | `packages/loot-core/src/server/main.ts` (handlers object) |
| Redux store | `packages/desktop-client/src/redux/store.ts` |
| Entity types | `packages/loot-core/src/types/models/` |
| Query builder | `packages/loot-core/src/shared/query.ts` |
| Theme | `packages/component-library/src/theme.ts` |
| Sync logic | `packages/loot-core/src/server/sync/index.ts` |

---

## What AGENTS.md Covers (Read It!)

The repo has an excellent `AGENTS.md` file that covers:
- All commands and their purposes
- Code style conventions
- Import ordering rules
- Testing patterns
- Troubleshooting guide
- Code quality checklist

**Highly recommended as your primary reference.**

---

## Onboarding Checklist

- [ ] Read this document
- [ ] Read `AGENTS.md` (comprehensive developer guide)
- [ ] Run `yarn start` and explore the UI
- [ ] Read `packages/loot-core/src/server/main.ts` (handler registration)
- [ ] Read `packages/desktop-client/src/index.tsx` (React entry)
- [ ] Trace a simple flow: component → send() → handler → database
- [ ] Run `yarn typecheck` and `yarn test`
- [ ] Make a small change and verify the workflow
- [ ] Join Discord for questions: https://discord.gg/pRYNYr4W5A

---

## Questions? Areas to Avoid Early On?

**Safe starting areas:**
- UI components in `desktop-client/src/components/`
- Simple handlers in `loot-core/src/server/`
- Tests (good way to learn the codebase)

**Avoid until familiar:**
- Sync system (`loot-core/src/server/sync/`)
- Rules engine (`components/rules/`)
- AQL compiler (`server/aql/compiler.ts`)
- CRDT implementation (`packages/crdt/`)

---

*Last updated: February 2026*
