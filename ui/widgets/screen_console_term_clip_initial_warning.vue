<!--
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
-->

<template>
  <div class="screen-error-clip">
    <div class="screen-error-title">
      Remote is trying to copy following {{ bytesToStr(content.total) }}
      of data into your system's clipboard:
    </div>
    <Preview :content="content" @updated="updated" />
    <div class="screen-error-title">
      Do you want to allow it?
    </div>
  </div>
</template>

<script>
import {
  default as Preview,
  Content as PreviewContent,
} from "./screen_console_term_clip_preview.vue";
import { bytesToStr } from "./common.js";

export default {
  components: {
    Preview,
  },
  props: {
    content: PreviewContent,
  },
  methods: {
    bytesToStr(n) {
      const r = bytesToStr(n);
      return r.Bytes + " " + r.Unit.toLowerCase();
    },
    updated() {
      this.$emit("updated");
    },
  },
}
</script>
