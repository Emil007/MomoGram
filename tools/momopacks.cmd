@echo off
rem Makes the .momopack files of a whole dump folder with every CPU core (see tools\momopacks.mjs).
rem   tools\momopacks.cmd "<dump folder>" "<output folder>" [--jobs N]
if not exist "%~dp0..\node_modules" (pushd "%~dp0.." & call npm install --no-audit --no-fund & popd)
node "%~dp0momopacks.mjs" %*
