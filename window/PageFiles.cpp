#include "window/PageFiles.h"
#include "UI.h"

static juce::WebBrowserComponent::Resource resource (const void* data, size_t size, const juce::String& type)
{
    const auto* bytes = static_cast<const std::byte*> (data);
    return { std::vector<std::byte> (bytes, bytes + size), type };
}

std::optional<juce::WebBrowserComponent::Resource> pageFile (const juce::String& url, const Processor& processor)
{
    const auto path = url.upToFirstOccurrenceOf ("?", false, false);
    juce::MemoryBlock data;
    if (path.startsWith ("/beat/"))
    {
        const auto file = processor.beatFile (path.substring (6)); // shortcut: the whole file each time, fine for beats; stream it if long mixes come up
        if (file == juce::File() || ! file.loadFileAsData (data)) return std::nullopt;
        return resource (data.getData(), data.getSize(), file.hasFileExtension ("mp3") ? "audio/mpeg" : "audio/wav");
    }

    // The files in page-files.txt are built in. JUCE knows them by name, without their folder.
    const auto name = path == "/" ? juce::String ("index.html") : path.fromLastOccurrenceOf ("/", false, false);
    for (int i = 0; i < UI::namedResourceListSize; ++i)
    {
        if (name != UI::originalFilenames[i]) continue;
        int size = 0;
        const auto* bytes = UI::getNamedResource (UI::namedResourceList[i], size);
        return resource (bytes, (size_t) size, name.endsWith (".html") ? "text/html" : name.endsWith (".js") ? "text/javascript"
                                             : "text/css");
    }
    return std::nullopt;
}
