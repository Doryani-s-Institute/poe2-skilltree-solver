package main

import (
	"os/exec"
	"syscall"
)

func hideJewelWindow(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true} }
