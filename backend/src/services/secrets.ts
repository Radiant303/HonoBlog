import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { AppError } from "../common/common";
import { isHexadecimal } from "../utils/text";

export function encryptionKey(value: string | undefined): Buffer {
  if (!value) throw new AppError("MODEL_ENCRYPTION_NOT_CONFIGURED", "模型密钥加密尚未配置，请联系部署者。", 503);
  const encoding = value.length === 64 && isHexadecimal(value) ? "hex" : "base64";
  const key = Buffer.from(value, encoding);
  if (key.length !== 32) throw new AppError("MODEL_ENCRYPTION_NOT_CONFIGURED", "模型加密主密钥必须为 32 字节。", 503);
  return key;
}

export function encrypt(value: string, key: Buffer): string {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function decrypt(value: string, key: Buffer): string {
  try {
    const [version, iv, tag, body] = value.split(".");
    if (version !== "v1" || !iv || !tag || !body) throw new Error();
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(body, "base64url") ?? Buffer.alloc(0), decipher.final()]).toString("utf8");
  } catch {
    throw new AppError("MODEL_CONFIG_INVALID", "已保存的模型密钥无法解密，请重新配置。", 503);
  }
}
