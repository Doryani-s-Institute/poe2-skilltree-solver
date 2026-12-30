//go:build !windows

package main

import "os/exec"

func hideJewelWindow(cmd *exec.Cmd) {}
