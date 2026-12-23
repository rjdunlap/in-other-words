# Themes

Every place in the game is an entry in one of the `.txt` files here. No code is needed to add one.

    # Name | tier | background hue, accent hue
    ANSWER: The clue
    ANSWER: Another clue
    any other words that fit go on lines like this one

- **Tier** runs from 1 (easy) to 5. Higher tiers cost and pay more.
- **Clues:** at least 12, with answers of 3 to 8 letters. Eight are drawn for each board.
- **Words:** at least 60 besides the answers. Endings such as -S, -ED and -ING count by themselves.

Then run `npm run build`. It checks everything and says what to fix. A word that is right but missing
from the dictionary goes in `extra.txt`, and one without a meaning in `tools/definitions.txt`.
