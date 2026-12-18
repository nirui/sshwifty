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
  <pre class="screen-error-clip-preview">{{ filterContent(content.content) }}</pre>
</template>

<script>
import "./screen_console_term_clip_preview.css";

export class Content {
  constructor() {
    this.content = "";
    this.total = 0;
  }

  update(content) {
    this.content = content;
    this.total += content.length;
  }

  clear() {
    this.content = "";
    this.total = 0;
  }
}

export default {
  props: {
    content: {
      type: Content,
      default: () => {
        return new Content();
      },
    },
  },
  updated: function() {
    this.$emit("updated");
  },
  methods: {
    filterContent(content) {
      try {
        return (new TextDecoder("utf-8", { ignoreBOM: true }))
          .decode((new TextEncoder()).encode(content));
      } catch(e) {
        return "[Bad data]"
      }
    },
  },
}
</script>
