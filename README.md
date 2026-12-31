# TypeOut

an open source FL Studio plugin that catches your beat when you export it. export like normal, and TypeOut shows the waveform, BPM and key.

## how to set it up

you build TypeOut yourself. you need Git, the latest CMake, and Microsoft's free [C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/). pick **Desktop development with C++** when you install them. you can use VS Code for everything else.

1. close FL Studio.
2. open PowerShell as administrator and run this:

   ```powershell
   cd ~
   git clone https://github.com/gparkman/TypeOut.git
   cd TypeOut
   cmake -S . -B build
   cmake --build build --config Release --parallel 8
   Copy-Item build\TypeOut_artefacts\Release\VST3\TypeOut.vst3 'C:\Program Files\Common Files\VST3' -Recurse -Force
   ```

3. in FL Studio, go to **Options > Manage plugins** and click **Find installed plugins**.

if the build complains about long paths, use a shorter build folder.

## how to use it

1. put TypeOut in the last slot of the master track, so it hears the whole beat with all your master effects.
2. click **Export your beat**. TypeOut presses Ctrl+R for you, and FL Studio starts its own export.
3. pick a name and export an mp3, a wav or both.
4. your beat shows up with its name, length, waveform, BPM and key.

always start from that button. TypeOut doesn't catch an export you start on your own.

the BPM comes from your project, and TypeOut works out the key from the sound. if you change them, your values stay for the next beats too, until you click **Remove**.

left-click the waveform to play from the start, or right-click to play from that spot. **Remove** clears the beat, BPM and key from TypeOut, but your exported file stays where you saved it.

## what it doesn't do

- **as of now, it only works in FL Studio on Windows.**
- it only opens mp3 and wav. if you export anything else, like flac or ogg, you hear a copy TypeOut recorded during the export.
- it can get the key wrong, so check it before you use it.

## where the code is

the plugin is written in C++ with JUCE, and the window you see is a web page in plain JavaScript. the folders are named after what they do, so the export code is in `export/` and the BPM and key code is in `bpm-key/`.

## how to test it

**every PR runs these checks on GitHub.** to run them yourself, you also need [Node.js](https://nodejs.org) and Chrome. run this in the TypeOut folder:

```powershell
npm install --prefix "$env:TEMP\typeout-check" --no-save playwright-core@1.66.1 eslint@10.17.0 '@eslint/js@10.0.1' globals@17.15.1
$env:TYPEOUT_PLAYWRIGHT = "$env:TEMP\typeout-check\node_modules\playwright-core"
cmake -S . -B build-test -DTYPEOUT_TESTING=ON
cmake --build build-test --config Release --parallel 8
node checks/run.js build-test
```

don't install the plugin from `build-test`. it's only for the checks.

if you only changed the page, skip the build and run `node checks/run.js page`.

## license

copyright 2026 gparkman. TypeOut is open source under the [AGPLv3](LICENSE). code from other people keeps its own license, listed in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
