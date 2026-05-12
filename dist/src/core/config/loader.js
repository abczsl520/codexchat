import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { codexchatConfigSchema } from "./schema.js";
import { resolveUserPath } from "../../utils/paths.js";
const DEFAULT_CONFIG_PATH = path.resolve("config/default.yaml");
const USER_CONFIG_PATH = "~/.codexchat/config.yaml";
function readYaml(filePath) {
    return YAML.parse(fs.readFileSync(filePath, "utf8"));
}
function defaultSource(configPath) {
    if (configPath)
        return resolveUserPath(configPath);
    const userConfig = resolveUserPath(USER_CONFIG_PATH);
    return fs.existsSync(userConfig) ? userConfig : DEFAULT_CONFIG_PATH;
}
export function loadConfig(configPath) {
    const source = defaultSource(configPath);
    const parsed = codexchatConfigSchema.parse(readYaml(source));
    return { config: parsed, source };
}
export function ensureRuntimeDirs(config) {
    fs.mkdirSync(resolveUserPath(config.paths.dataDir), { recursive: true });
    fs.mkdirSync(resolveUserPath(config.paths.logDir), { recursive: true });
}
export function ensureUserConfig() {
    const target = resolveUserPath(USER_CONFIG_PATH);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (!fs.existsSync(target))
        fs.copyFileSync(DEFAULT_CONFIG_PATH, target);
    return target;
}
