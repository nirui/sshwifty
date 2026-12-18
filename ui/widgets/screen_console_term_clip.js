import { ClipboardAddon, Base64 } from "@xterm/addon-clipboard";
import {
  defaultIndicator,
  Action as IndicatorAction,
  Indicator,
} from "./screen_indicator.vue";
import InitialWarning from "./screen_console_term_clip_initial_warning.vue";
import AcceptingPreview from "./screen_console_term_clip_accepting.vue";
import { Content as AcceptingContent } from "./screen_console_term_clip_preview.vue";

const termClipboardWarningTimeout = 10000;

class CustomClipboardProvider {
  constructor(indicatorMsg) {
    this.contentUpdater = new AcceptingContent();
    this.alwaysAllowed = false;
    this.indicatorShown = false;
    this.indicatorMsg = indicatorMsg;
  }

  readText(selection) {
    // Only allow in-browser clipboard sharing. If user needs to import data
    // from their system clipboard, they can do that with Control+Shift+V
    return this.contentUpdater.content;
  }

  clearIndicator(kind) {
    if (!this.indicatorShown) {
      return;
    }
    this.indicatorMsg.dismiss(kind);
    this.indicatorShown = false;
  }

  showAlwaysAllowIndicator() {
    const INDICATOR_CLIPBOARD_ALWAYS_WRITE_WARNING = "CLIPBOARD_ALWAYS_WRITE";
    const self = this;
    const clearIndicator = () => {
      self.clearIndicator(INDICATOR_CLIPBOARD_ALWAYS_WRITE_WARNING);
    };
    self.indicatorShown = true;
    self.indicatorMsg.send(
      new Indicator(
        INDICATOR_CLIPBOARD_ALWAYS_WRITE_WARNING,
        AcceptingPreview,
        {
          content: self.contentUpdater,
        },
        "info",
        [
          new IndicatorAction("\u{2715} Stop accepting", (uid, ok) => {
            clearIndicator();
            self.contentUpdater.clear();
            if (!ok) {
              return;
            }
            self.alwaysAllowed = false;
          }),
        ],
      ),
    );
  }

  async writeTextToSysClipboard(text) {
    const self = this;
    try {
      return await navigator.clipboard.writeText(text).then((e) => {
        self.contentUpdater.update(text);
      });
    } catch (e) {
      if (this.clipboardWriteErrorTimeout) {
        return;
      }
      const INDICATOR_CLIPBOARD_WRITE_ERROR = "CLIPBOARD_WRITE_ERROR";
      this.indicatorMsg.send(
        defaultIndicator(
          INDICATOR_CLIPBOARD_WRITE_ERROR,
          "unable to copy to clipboard: " + e,
          "error",
          [],
        ),
      );
      const self = this;
      self.clipboardWriteErrorTimeout = setTimeout(() => {
        self.indicatorMsg.dismiss(INDICATOR_CLIPBOARD_WRITE_ERROR);
        self.clipboardWriteErrorTimeout = null;
      }, termClipboardWarningTimeout);
    }
  }

  async writeTextToMemClipboard(text) {
    if (this.indicatorShown) {
      return;
    }
    this.contentUpdater.clear();
    this.contentUpdater.update(text);
    const self = this;
    const INDICATOR_CLIPBOARD_WRITE_WARNING = "CLIPBOARD_WRITE_WARNING";
    const clearIndicator = () => {
      self.clearIndicator(INDICATOR_CLIPBOARD_WRITE_WARNING);
    };
    const copyCached = () => {
      const old = self.contentUpdater.content;
      self.contentUpdater.clear();
      self.writeTextToSysClipboard(old);
    };
    self.indicatorShown = true;
    self.indicatorMsg.send(
      new Indicator(
        INDICATOR_CLIPBOARD_WRITE_WARNING,
        InitialWarning,
        {
          content: self.contentUpdater,
        },
        "warning",
        [
          new IndicatorAction("\u{2297} Don't copy", (uid, ok) => {
            clearIndicator();
            self.contentUpdater.clear();
          }),
          new IndicatorAction("\u{2398} Copy this once", (uid, ok) => {
            clearIndicator();
            if (!ok) {
              self.contentUpdater.clear();
              return;
            }
            copyCached();
          }),
          new IndicatorAction("Allow copy for this session", (uid, ok) => {
            clearIndicator();
            if (!ok) {
              self.contentUpdater.clear();
              return;
            }
            copyCached();
            self.alwaysAllowed = true;
            self.showAlwaysAllowIndicator();
          }),
        ],
      ),
    );
  }

  async writeText(selection, text) {
    if (!text || text.length <= 0) {
      return;
    }
    if (this.alwaysAllowed) {
      return await this.writeTextToSysClipboard(text);
    }
    return await this.writeTextToMemClipboard(text);
  }
}

export class XTermClipboardAddon {
  constructor(indicatorMsg) {
    this.clip = new ClipboardAddon(
      new Base64(),
      new CustomClipboardProvider(indicatorMsg),
    );
  }

  activate(terminal) {
    this.clip.activate(terminal);
  }

  dispose() {
    this.clip.dispose();
  }
}
