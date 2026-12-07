// Sshwifty - A Web SSH client
//
// Copyright (C) 2019-2025 Ni Rui <ranqus@gmail.com>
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

package controller

import (
	"crypto/hmac"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"strconv"
	"time"

	"github.com/nirui/sshwifty/application/configuration"
	"github.com/nirui/sshwifty/application/log"
)

type socketVerification struct {
	socket

	heartbeat     string
	timeout       string
	configRspBody []byte
}

type socketRemotePreset struct {
	Title    string            `json:"title"`
	Type     string            `json:"type"`
	Host     string            `json:"host"`
	TabColor string            `json:"tab_color"`
	Meta     map[string]string `json:"meta"`
}

type socketAccessConfiguration struct {
	Presets       []socketRemotePreset `json:"presets"`
	ServerMessage string               `json:"server_message"`
}

func newSocketAccessConfiguration(
	remotes []configuration.Preset,
	serverMessage string,
) socketAccessConfiguration {
	presets := make([]socketRemotePreset, len(remotes))
	for i := range presets {
		presets[i] = socketRemotePreset{
			Title:    remotes[i].Title,
			Type:     remotes[i].Type,
			Host:     remotes[i].Host,
			TabColor: remotes[i].TabColor,
			Meta:     remotes[i].Meta,
		}
	}
	return socketAccessConfiguration{
		Presets:       presets,
		ServerMessage: parseServerMessage(html.EscapeString(serverMessage)),
	}
}

func buildAccessConfigRespondBody(accessCfg socketAccessConfiguration) []byte {
	mData, mErr := json.Marshal(accessCfg)
	if mErr != nil {
		panic(fmt.Errorf("unable to marshal remote data: %s", mErr))
	}
	return mData
}

func newSocketVerification(
	s socket,
	srvCfg configuration.Server,
	commCfg configuration.Common,
) socketVerification {
	return socketVerification{
		socket: s,
		heartbeat: strconv.FormatFloat(
			srvCfg.HeartbeatTimeout.Seconds(), 'f', 0, 64),
		timeout: strconv.FormatFloat(
			srvCfg.ReadTimeout.Seconds(), 'f', 0, 64),
		configRspBody: buildAccessConfigRespondBody(
			newSocketAccessConfiguration(
				commCfg.Presets,
				srvCfg.ServerMessage,
			),
		),
	}
}

func (s socketVerification) accessAllowedMethods() string {
	return "GET"
}

func (s socketVerification) authKey(r *http.Request) []byte {
	timeMixer := strconv.FormatInt(time.Now().Unix()/100, 10)
	if len(s.commonCfg.SharedKey) > 0 {
		return hashCombineSocketKeys(
			timeMixer,
			s.commonCfg.SharedKey,
		)[:32]
	}
	return hashCombineSocketKeys(
		timeMixer,
		"DEFAULT VERIFY KEY",
	)[:32]
}

func (s socketVerification) setServerConfigRespond(
	hd *http.Header, w http.ResponseWriter) {
	hd.Add("X-Heartbeat", s.heartbeat)
	hd.Add("X-Timeout", s.timeout)
	if s.commonCfg.OnlyAllowPresetRemotes {
		hd.Add("X-OnlyAllowPresetRemotes", "yes")
	}
	hd.Add("Content-Type", "text/json; charset=utf-8")
	w.Write(s.configRspBody)
}

func (s socketVerification) Get(
	w *ResponseWriter, r *http.Request, l log.Logger) error {
	hd := w.Header()
	key := r.Header.Get("X-Key")
	if len(key) <= 0 {
		if len(s.commonCfg.SharedKey) <= 0 {
			hd.Add("X-Key", base64.StdEncoding.EncodeToString(s.mixerKey(r)))
			s.setServerConfigRespond(&hd, w)
			return nil
		}
		// Do not reveal a SharedKey derived value before authentication,
		// it would allow offline guessing of the SharedKey. The client
		// only needs a non-empty placeholder at this stage
		placeholder := make([]byte, 64)
		if _, rErr := rand.Read(placeholder); rErr != nil {
			return ErrSocketUnableToGenerateKey
		}
		hd.Add("X-Key", base64.StdEncoding.EncodeToString(placeholder))
		return ErrSocketInvalidAuthKey
	}
	if len(key) > 64 {
		return ErrSocketInvalidAuthKey
	}
	// Delay the brute force attack. Use it with connection limits (via
	// iptables or nginx etc)
	time.Sleep(500 * time.Millisecond)
	decodedKey, decodedKeyErr := base64.StdEncoding.DecodeString(key)
	if decodedKeyErr != nil {
		return NewError(http.StatusBadRequest, decodedKeyErr.Error())
	}
	authKey := s.authKey(r)
	if !hmac.Equal(authKey, decodedKey) {
		return ErrSocketAuthFailed
	}
	hd.Add("X-Key", base64.StdEncoding.EncodeToString(s.mixerKey(r)))
	s.setServerConfigRespond(&hd, w)
	return nil
}
