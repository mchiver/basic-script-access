# Files, programs and the web

This is for people writing scripts. It describes three objects a host may hand a [BasicScript](https://github.com/mchiver/basic-script) script: `Files`, `Programs` and `Web`. The language itself reaches nothing outside the script: there is no `Open`, no `Shell`, no `CreateObject`.

Whether a host hands these objects over, and under which names, is the host's to say; `Files`, `Programs` and `Web` are the names they usually have. Where a host has not handed one over, its name is error 424.

| Call | What it does |
|---|---|
| `Files.Read(name)` | The text of a file. |
| `Files.Write name, text` | Writes a file, in place of what was there. |
| `Programs.Run(command)` | Runs a command and gives what it printed. |
| `Web.Get(address)` | The text an address answers with. The address begins with `http://` or `https://`. |
| `Web.Post(address, text [, type])` | Sends text to an address and gives the text of the answer. *type* says what the text is (`"application/json"`); without it, plain text. |

A name that is not a whole path is taken from a folder the host chose. Text is read and written as UTF-8.

## The host is asked first

Before a file is read or written, a command run, or anything sent, the host decides whether this script may do it: by a rule, or by asking the person at the screen. The script waits for the answer, and that wait does not count against its limit of time. If the answer is no, the call fails with error 70, Permission denied, and nothing was done. It is an error like any other, and a script can handle it:

```vb
Function Notes()
    On Error Resume Next
    Notes = Files.Read("notes.txt")
    Select Case Err.Number
        Case 0
        Case 70: Notes = "(not allowed to read the notes)"
        Case 53: Notes = "(there are no notes yet)"
        Case Else: Notes = "(" & Err.Description & ")"
    End Select
End Function
```

## What can go wrong

| What went wrong | Error |
|---|---|
| The host did not allow it | 70 |
| The file to read is not there | 53 |
| The folder of the file to write is not there | 76 |
| The file cannot be reached: it is a folder, in use, or protected | 75 |
| The disk is full | 61 |
| A call without a name, a command or a proper address | 5 |
| The command ended with a failure, could not be run, or ran too long | 440 |
| The address answered with a failure (`404`), or nobody answered | 440 |

For error 440, `Err.Description` says what happened: `the program ended with code 1: ...`, `https://example.com/x answered 404 Not Found`.

An address that answers by pointing to another address is followed, and the host is asked about that address too.
