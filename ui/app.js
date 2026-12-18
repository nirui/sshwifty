// Sshwifty - A Web SSH client
//
// Copyright (C) 2019-2026 Ni Rui <ranqus@gmail.com>
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as
// published by the Free Software Foundation, either version 3 of the
// License, or (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

import Vue from "vue";
import "./app.css";
import Auth from "./auth.vue";
import { Colors as ControlColors } from "./commands/color.js";
import { Commands } from "./commands/commands.js";
import { Controls } from "./commands/controls.js";
import { Presets } from "./commands/presets.js";
import * as common from "./commands/common.js";
import * as ssh from "./commands/ssh.js";
import * as telnet from "./commands/telnet.js";
import "./common.css";
import * as sshctl from "./control/ssh.js";
import * as telnetctl from "./control/telnet.js";
import * as cipher from "./crypto.js";
import Home from "./home.vue";
import "./landing.css";
import Loading from "./loading.vue";
import { Socket } from "./socket.js";
import * as stream from "./stream/common.js";
import * as xhr from "./xhr.js";

const backendQueryRetryDelay = 2000;

const maxTimeDiff = 30000;

const updateIndicatorMaxDisplayTime = 3000;

const mainTemplate = `
<home
  v-if="page == 'app'"
  :host-path="hostPath"
  :query="query"
  :connection="socket"
  :controls="controls"
  :commands="commands"
  :server-message="serverMessage"
  :preset-data="presetData.presets"
  :restricted-to-presets="presetData.restricted"
  :view-port="viewPort"
  @navigate-to="changeURLHash"
  @tab-opened="tabOpened"
  @tab-closed="tabClosed"
  @tab-updated="tabUpdated"
></home>
<auth
  v-else-if="page == 'auth'"
  :error="authErr"
  @auth="submitAuth"
></auth>
<loading class="app-error-message" v-else :error="loadErr"></loading>
`.trim();

const socksInterface = "/sshwifty/socket";
const socksVerificationInterface = socksInterface + "/verify";
const socksKeyTimeTruncater = 100 * 1000;
const socksDefaultKey = "DEFAULT VERIFY KEY";
const socksKeySize = 32;
const socksMaxAuthRetries = 5;
const socksDefaultPBKDF2Salt = String.fromCharCode.apply(
  null,
  new Uint8Array(16),
); // Default salt is 16 zeros
const socksDefaultPBKDF2Cost = 300000;
const socksDefaultPBKDF2KeyLen = 32;

function startApp(rootEl) {
  const pageTitle = document.title;

  let uiControlColors = new ControlColors();

  function getCurrentKeyMixer() {
    return Number(
      Math.trunc(new Date().getTime() / socksKeyTimeTruncater),
    ).toString();
  }

  function parseServerKeyParameters(input) {
    if (!input || input.length <= 0) {
      throw new Error("server key parameters must not be empty");
    }
    const p = JSON.parse(atob(input));
    return {
      mixer: p.Mixer ? atob(p.Mixer) : "",
      salt: p.Salt ? atob(p.Salt) : "",
      cost: p.Cost > 0 ? p.Cost : 0,
      size: p.Size > 0 ? p.Size : 0,
      socketKeySize: p.SocketKeySize > 0 ? p.SocketKeySize : 0,
    };
  }

  function buildDefaultKeyParameters(input) {
    return {
      mixer: "",
      salt: socksDefaultPBKDF2Salt,
      cost: socksDefaultPBKDF2Cost,
      size: socksDefaultPBKDF2KeyLen,
      socketKeySize: socksKeySize,
    };
  }

  function isDefaultKeySalt(salt) {
    return socksDefaultPBKDF2Salt === salt;
  }

  function selectSocketKey(privateKey) {
    return privateKey.length > 0 ? privateKey : socksDefaultKey;
  }

  async function buildCheckKey(privateKey, keyOptions) {
    return await cipher.pbkdf2(
      common.strToBinary(privateKey),
      common.strToBinary(keyOptions.salt),
      keyOptions.cost,
      keyOptions.size,
    );
  }

  async function buildSocketKey(privateKey, keyOptions) {
    return await cipher.pbkdf2(
      common.strToBinary(
        privateKey + "+" + getCurrentKeyMixer() + "+" + keyOptions.mixer,
      ),
      common.strToBinary(keyOptions.salt),
      keyOptions.cost,
      keyOptions.socketKeySize,
    );
  }

  new Vue({
    el: rootEl,
    components: {
      loading: Loading,
      auth: Auth,
      home: Home,
    },
    data() {
      return {
        hostPath:
          window.location.protocol +
          "//" +
          window.location.host +
          window.location.pathname,
        query:
          window.location.hash.length > 0 &&
          window.location.hash.indexOf("#") === 0
            ? window.location.hash.slice(1, window.location.hash.length)
            : "",
        page: "loading",
        key: {},
        serverMessage: "",
        presetData: {
          presets: new Presets([]),
          restricted: false,
        },
        authErr: "",
        loadErr: "",
        socket: null,
        controls: new Controls([
          new telnetctl.Telnet(uiControlColors),
          new sshctl.SSH(uiControlColors),
        ]),
        commands: new Commands([new telnet.Command(), new ssh.Command()]),
        tabUpdateIndicator: null,
        viewPort: {
          dim: {
            width: 0,
            height: 0,
            renew(width, height) {
              this.width = width;
              this.height = height;
            },
          },
          updater: false,
          update() {
            this.updater = !this.updater;
          },
        },
        viewPortUpdaters: {
          width: 0,
          height: 0,
          dimResizer: null,
        },
      };
    },
    watch: {
      loadErr() {
        this.isErrored()
          ? document.body.classList.add("app-error")
          : document.body.classList.remove("app-error");
      },
      authErr() {
        this.isErrored()
          ? document.body.classList.add("app-error")
          : document.body.classList.remove("app-error");
      },
    },
    mounted() {
      const self = this;

      self.tryInitialAuth();

      self.viewPortUpdaters.dimResizer = () => {
        self.viewPortUpdaters.height = window.innerHeight;
        self.viewPortUpdaters.width = window.innerWidth;

        self.$nextTick(() => {
          self.viewPort.dim.renew(
            self.viewPortUpdaters.width,
            self.viewPortUpdaters.height,
          );
        });
      };

      window.addEventListener("resize", self.viewPortUpdaters.dimResizer);
    },
    beforeDestroy() {
      window.removeEventListener("resize", self.viewPortUpdaters.dimResizer);
    },
    methods: {
      changeTitleInfo(newTitleInfo) {
        document.title = newTitleInfo + " " + pageTitle;
      },
      resetTitleInfo() {
        document.title = pageTitle;
      },
      changeURLHash(newHash) {
        window.location.hash = newHash;
      },
      isErrored() {
        return this.authErr.length > 0 || this.loadErr.length > 0;
      },
      async getSocketCheckKey(privateKey, keyOptions) {
        return await buildCheckKey(selectSocketKey(privateKey), keyOptions);
      },
      async getSocketSocketKey(privateKey, keyOptions) {
        return await buildSocketKey(selectSocketKey(privateKey), keyOptions);
      },
      buildBackendSocketURLs() {
        return {
          webSocket: socksInterface,
          keepAlive: socksInterface,
        };
      },
      buildSocket(key, dialTimeout, heartbeatInterval) {
        return new Socket(
          this.buildBackendSocketURLs(),
          key,
          dialTimeout * 1000,
          heartbeatInterval * 1000,
        );
      },
      executeHomeApp(authResult, key) {
        let authData = JSON.parse(authResult.data);
        this.serverMessage = authData.server_message
          ? authData.server_message
          : "";
        this.presetData = {
          presets: new Presets(authData.presets ? authData.presets : []),
          restricted: authResult.onlyAllowPresetRemotes,
        };
        this.socket = this.buildSocket(
          key,
          authResult.timeout,
          authResult.heartbeat,
        );
        this.page = "app";
      },
      async requestAuth(privateKey, keyOptions) {
        let headers = {};
        let checkKey;
        if (Object.keys(keyOptions).length > 0) {
          checkKey = await this.getSocketCheckKey(privateKey, keyOptions);
        } else {
          checkKey = await this.getSocketCheckKey(
            privateKey,
            buildDefaultKeyParameters(),
          );
        }
        headers["X-Key"] = checkKey
          ? btoa(String.fromCharCode.apply(null, new Uint8Array(checkKey)))
          : "";
        const h = await xhr.get(socksVerificationInterface, headers);
        const serverDate = h.getResponseHeader("Date");
        return {
          result: h.status,
          key: parseServerKeyParameters(h.getResponseHeader("X-Key")),
          timeout: parseInt(xhr.getResponseHeader(h, "X-Timeout", "0"), 10),
          heartbeat: parseInt(xhr.getResponseHeader(h, "X-Heartbeat", "0"), 10),
          date: serverDate ? new Date(serverDate) : null,
          onlyAllowPresetRemotes:
            h.getResponseHeader("X-OnlyAllowPresetRemotes") === "yes",
          data: h.responseText,
        };
      },
      isKeyInitialized() {
        return Object.keys(this.key).length > 0;
      },
      async doAuth(privateKey) {
        let e;
        for (let i = 0; socksMaxAuthRetries > i; i++) {
          try {
            const retry = !this.isKeyInitialized();
            const result = await this.requestAuth(privateKey, this.key);
            this.key = result.key;
            if (
              retry &&
              result.result !== 200 &&
              isDefaultKeySalt(result.key.salt)
            ) {
              continue;
            }
            return result;
          } catch (err) {
            e = err;
          }
        }
        if (e) {
          throw e;
        }
        throw new Error("Unable to obtain authentication parameters");
      },
      async tryInitialAuth() {
        try {
          let result = await this.doAuth("");

          if (result.date) {
            let serverRespondTime = result.date,
              serverRespondTimestamp = serverRespondTime.getTime(),
              clientCurrent = new Date(),
              clientTimestamp = clientCurrent.getTime(),
              timeDiff = Math.abs(serverRespondTimestamp - clientTimestamp);

            if (timeDiff > maxTimeDiff) {
              this.loadErr =
                "The datetime difference between current client " +
                "and the Sshwifty server is beyond the operational tolerance." +
                "\r\n\r\n" +
                "The server time was " +
                serverRespondTime +
                ", and the client time was " +
                clientCurrent +
                ", resulted a " +
                timeDiff +
                "ms time difference, exceeding the " +
                "limitation of " +
                maxTimeDiff +
                "ms.\r\n\r\n" +
                "Try reload the page, see if the problem persists. And if " +
                "it did, please make sure both the server and the client are " +
                "having the correct time settings";

              return;
            }
          }

          let self = this;
          switch (result.result) {
            case 200:
              this.executeHomeApp(result, {
                async fetch() {
                  let result = await self.doAuth("");
                  if (result.result !== 200) {
                    throw new Error(
                      "Unable to fetch key from remote, unexpected " +
                        "error code: " +
                        result.result,
                    );
                  }
                  return await self.getSocketSocketKey("", self.key);
                },
              });
              break;

            case 403:
              this.page = "auth";
              break;

            case 0:
              setTimeout(() => {
                this.tryInitialAuth();
              }, backendQueryRetryDelay);
              break;

            default:
              alert("Unexpected backend query status: " + result.result);
          }
        } catch (e) {
          this.loadErr = "Unable to initialize client application: " + e;
        }
      },
      async submitAuth(passphrase) {
        this.authErr = "";

        try {
          let result = await this.doAuth(passphrase);

          let self = this;
          switch (result.result) {
            case 200:
              this.executeHomeApp(result, {
                async fetch() {
                  let result = await self.doAuth(passphrase);
                  if (result.result !== 200) {
                    throw new Error(
                      "Unable to fetch key from remote, unexpected " +
                        "error code: " +
                        result.result,
                    );
                  }
                  return await self.getSocketSocketKey(passphrase, self.key);
                },
              });
              break;

            case 403:
              this.authErr = "Authentication has failed. Wrong passphrase?";
              break;

            default:
              this.authErr =
                "Unexpected backend query status: " + result.result;
          }
        } catch (e) {
          this.authErr = "Unable to authenticate: " + e;
        }
      },
      updateTabTitleInfo(tabs, updated) {
        if (tabs.length <= 0) {
          this.resetTitleInfo();

          return;
        }

        this.changeTitleInfo("(" + tabs.length + (updated ? "*" : "") + ")");
      },
      tabOpened(tabs) {
        this.tabUpdated(tabs);
      },
      tabClosed(tabs) {
        if (tabs.length > 0) {
          this.updateTabTitleInfo(tabs, this.tabUpdateIndicator !== null);

          return;
        }

        if (this.tabUpdateIndicator) {
          clearTimeout(this.tabUpdateIndicator);
          this.tabUpdateIndicator = null;
        }

        this.updateTabTitleInfo(tabs, false);
      },
      tabUpdated(tabs) {
        if (this.tabUpdateIndicator) {
          clearTimeout(this.tabUpdateIndicator);
          this.tabUpdateIndicator = null;
        }

        this.updateTabTitleInfo(tabs, true);

        this.tabUpdateIndicator = setTimeout(() => {
          this.tabUpdateIndicator = null;
          this.updateTabTitleInfo(tabs, false);
        }, updateIndicatorMaxDisplayTime);
      },
    },
  });
}

function initializeClient() {
  let landingRoot = document.getElementById("landing");

  if (!landingRoot) {
    return;
  }

  if (process.env.NODE_ENV === "development") {
    console.log("Currently in Development environment");
  }

  window.addEventListener("unhandledrejection", function (e) {
    console.error("Error:", e);
  });

  window.addEventListener("error", function (e) {
    console.error("Error:", e);
  });

  landingRoot.parentNode.removeChild(landingRoot);

  let normalRoot = document.createElement("div");
  normalRoot.setAttribute("id", "app");
  normalRoot.innerHTML = mainTemplate;

  document.body.insertBefore(normalRoot, document.body.firstChild);

  startApp(normalRoot);
}

window.addEventListener("load", initializeClient);
document.addEventListener("load", initializeClient);
document.addEventListener("DOMContentLoaded", initializeClient);
