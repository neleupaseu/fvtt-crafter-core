import { MODULE_ID } from "../constants.mjs";

/**
 * 데이터 백업: 월드 데이터(GM)와 개인 데이터를 JSON 파일로 내보내고 불러온다.
 */
const WORLD_KEYS = ["store.wiki", "store.clues", "playerTags", "featuresWorld", "clientDefaults", "userData"];
const CLIENT_KEYS = ["featuresClient", "notes", "customCommands"];

function download(obj, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const read = k => { try { return game.settings.get(MODULE_ID, k); } catch { return undefined; } };
const stamp = () => new Date().toISOString().slice(0, 10);

export function exportWorldData() {
  if (!game.user.isGM) return;
  const data = Object.fromEntries(WORLD_KEYS.map(k => [k, read(k)]));
  download({ kind: "crafter-world", version: game.modules.get(MODULE_ID)?.version, world: game.world.title, data }, `crafter-월드백업-${game.world.id}-${stamp()}.json`);
}

export function exportMyData() {
  const data = Object.fromEntries(CLIENT_KEYS.map(k => [k, read(k)]));
  download({ kind: "crafter-client", version: game.modules.get(MODULE_ID)?.version, user: game.user.name, data }, `crafter-내설정-${stamp()}.json`);
}

/** 파일을 골라 불러온다. 덮어쓰기 전에 무엇이 들어있는지 확인받는다. */
export function importData() {
  return new Promise(resolve => {
    const pick = document.createElement("input");
    pick.type = "file"; pick.accept = ".json,application/json";
    pick.addEventListener("change", async () => {
      try {
        const json = JSON.parse(await pick.files[0].text());
        const keys = json.kind === "crafter-world" ? WORLD_KEYS : json.kind === "crafter-client" ? CLIENT_KEYS : null;
        if (!keys) throw new Error("Crafter 백업 파일이 아니에요.");
        if (json.kind === "crafter-world" && !game.user.isGM) throw new Error("월드 백업은 GM만 불러올 수 있어요.");
        const count = k => { const v = json.data?.[k]; return Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : 0; };
        const summary = keys.filter(k => json.data?.[k] !== undefined).map(k => `${k} (${count(k)})`).join(", ");
        if (!window.confirm(`이 백업으로 덮어쓸까요?\n${summary}\n\n지금 데이터는 사라져요. 먼저 내보내기로 백업해 두는 걸 권해요.`)) return resolve(false);
        for (const k of keys) if (json.data?.[k] !== undefined) await game.settings.set(MODULE_ID, k, json.data[k]);
        ui.notifications.info("백업을 불러왔어요.");
        resolve(true);
      } catch (err) {
        ui.notifications.error(err.message ?? "백업을 불러오지 못했어요.");
        resolve(false);
      }
    });
    pick.click();
  });
}
