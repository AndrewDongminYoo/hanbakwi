import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const KEY = "hanbakwi.token";

/** The browser preview has no secure store, so it keeps the demo token for the tab only. */
export const tokenStorage = {
  async read(): Promise<string | null> {
    return Platform.OS === "web" ? sessionStorage.getItem(KEY) : SecureStore.getItemAsync(KEY);
  },
  async write(token: string | null): Promise<void> {
    if (Platform.OS === "web") {
      if (token) sessionStorage.setItem(KEY, token);
      else sessionStorage.removeItem(KEY);
    } else if (token) await SecureStore.setItemAsync(KEY, token);
    else await SecureStore.deleteItemAsync(KEY);
  },
};
