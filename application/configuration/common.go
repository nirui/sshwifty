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

package configuration

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha512"
	"crypto/subtle"
	"fmt"
	"time"

	"github.com/nirui/sshwifty/application/network"
)

type SharedKey string

const defaultSharedKey = "DEFAULT VERIFY KEY"

// WithDefault returns current SharedKey `s` or a default key if the `s` is
// empty
func (s SharedKey) WithDefault() string {
	if len(s) > 0 {
		return string(s)
	}
	return defaultSharedKey
}

const (
	PBKDF2Cost    = 300000
	PBKDF2KeyLen  = 32
	PBKDF2SaltLen = 16
)

// PasswordHash stores a password hash
type PasswordHash struct {
	hash []byte
	Salt [PBKDF2SaltLen]byte
	Cost int
	Size int
}

// Hash returns the hash data
func (s PasswordHash) Hash() []byte {
	return s.hash
}

// Compare returns true when current SharedKeyHash `k` is equal to the given
// hash `inputHash`
func (k PasswordHash) Compare(inputHash []byte) bool {
	return subtle.ConstantTimeCompare(k.hash, inputHash) == 1
}

// getSalt returns a salt for hashing current SharedKey
func (s SharedKey) getSalt() (salt [PBKDF2SaltLen]byte, err error) {
	if len(s) <= 0 {
		return // Use all-zero salt for default pass
	}
	if n, err := rand.Read(salt[:]); err != nil {
		err = fmt.Errorf("unable to obtain salt: %s", err)
	} else if n != len(salt) {
		err = fmt.Errorf("not enough seed data in salt")
	}
	return
}

// PasswordHash returns the hash of current SharedKey `s` or it's default with
// given `salt`
func (s SharedKey) PasswordHash(
	salt [PBKDF2SaltLen]byte,
	size int,
) (PasswordHash, error) {
	// Note: we'll be calling PasswordHash during each boot, meaning it's one
	// salt per-boot. It is still not perfectly safe, but should be good enough
	// since the returned PasswordHash there to replace plain-text password
	// submission
	h, err := pbkdf2.Key(
		sha512.New,
		string(s.WithDefault()),
		salt[:],
		PBKDF2Cost,
		PBKDF2KeyLen,
	)
	if err != nil {
		return PasswordHash{}, fmt.Errorf(
			"unable to generate hash for SharedKey: %s",
			err,
		)
	}
	return PasswordHash{
		hash: h,
		Salt: salt,
		Cost: PBKDF2Cost,
		Size: size,
	}, nil
}

// PasswordHash returns the hash of current SharedKey `s` or it's default with
// a randomly generated `salt`
func (s SharedKey) PasswordHashWithDefaultSalt() (PasswordHash, error) {
	salt, err := s.getSalt()
	if err != nil {
		return PasswordHash{}, err
	}
	return s.PasswordHash(salt, PBKDF2KeyLen)
}

// Common settings shared by multiple servers
type Common struct {
	HostName               string
	SharedKey              SharedKey
	SharedKeyHash          PasswordHash
	Dialer                 network.Dial
	DialTimeout            time.Duration
	Presets                []Preset
	PinnedSSHFingerprints  SSHHostFingerprints
	Hooks                  HookSettings
	OnlyAllowPresetRemotes bool
}
