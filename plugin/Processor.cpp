#include "plugin/Processor.h"
#include "plugin/Paths.h"

Processor::Processor()
    : AudioProcessor (BusesProperties().withInput ("Input", juce::AudioChannelSet::stereo())
                                       .withOutput ("Output", juce::AudioChannelSet::stereo())),
      Thread ("TypeOut"),
      tempRoot (paths::appData().getChildFile ("temp")),
      temp (tempRoot.getChildFile (juce::Uuid().toString()))
{
    for (const auto& dir : tempRoot.findChildFiles (juce::File::findDirectories, false))
        if (dir.withFileExtension ("lock").deleteFile())
            dir.deleteRecursively();
    for (const auto& stray : tempRoot.findChildFiles (juce::File::findFiles, false, "*.lock"))
        stray.deleteFile();

    tempRoot.createDirectory();
    inUse = temp.withFileExtension ("lock").createOutputStream();
    temp.createDirectory();
    startThread();
}

Processor::~Processor()
{
    stopThread (-1);
    writer.reset();
    watcher.cancel();
    temp.deleteRecursively();
    inUse.reset();
    temp.withFileExtension ("lock").deleteFile();
}

void Processor::run()
{
    while (! threadShouldExit())
    {
        wait (50);
        bool over = false;
        {
            const juce::ScopedLock sl (lock);
            over = exportOver();
        }
        if (over) finishExport();
    }
}

void Processor::saveDraft (const juce::var& d)
{
    const juce::ScopedLock sl (lock);
    draft = d;
}

const char* Processor::phaseName() const
{
    static const char* const names[] = { "idle", "waiting", "exporting" };
    return names[(int) phase];
}

void Processor::setPhase (Phase p)
{
    phase = p;
    listening = p == Phase::waiting || p == Phase::exporting;
    emit ("phase", object ({ { "phase", phaseName() } }));
}

void Processor::emit (const juce::String& name, const juce::var& data)
{
    events.push_back ({ ++eventCount, name, data });
    while (events.size() > 100) events.pop_front();
}

juce::int64 Processor::lastEvent() const
{
    const juce::ScopedLock sl (lock);
    return eventCount;
}

std::vector<Processor::Event> Processor::eventsAfter (juce::int64 seq) const
{
    const juce::ScopedLock sl (lock);
    std::vector<Event> out;
    for (const auto& e : events)
        if (e.seq > seq) out.push_back (e);
    return out;
}

juce::var Processor::beatVar() const
{
    if (beat == nullptr) return {};
    return object ({ { "id", beat->id }, { "name", beat->name }, { "secs", beat->secs },
                     { "bpm", beat->bpm }, { "peaks", beat->peaks }, { "audio", "/beat/" + beat->id } });
}

juce::var Processor::state()
{
    const juce::ScopedLock sl (lock);
    return object ({ { "phase", phaseName() },
                     { "beat", beatVar() },
                     { "draft", draft } });
}

juce::File Processor::beatFile (const juce::String& id) const
{
    const juce::ScopedLock sl (lock);
    return beat != nullptr && beat->id == id ? beat->audio : juce::File();
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new Processor(); }
