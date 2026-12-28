import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const KEY = "hanbakwi.token";
/** A session that could not be ended while the phone was offline. */
export const ENDED_KEY = "hanbakwi.ended";

/** The browser preview has no secure store, so it keeps the demo token for the tab only. */
export const tokenStorage = {
  async read(key = KEY): Promise<string | null> {
    return Platform.OS === "web" ? sessionStorage.getItem(key) : SecureStore.getItemAsync(key);
  },
  async write(token: string | null, key = KEY): Promise<void> {
    if (Platform.OS === "web") {
      if (token) sessionStorage.setItem(key, token);
      else sessionStorage.removeItem(key);
    } else if (token) await SecureStore.setItemAsync(key, token);
    else await SecureStore.deleteItemAsync(key);
  },
};
