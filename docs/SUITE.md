# Alfred dans la suite PostMelo : notes de réunion Cairn

Sur un événement, la rubrique **Notes liées** relie Alfred à Cairn (CAIRN-175).

![Notes liées d'un événement](images/notes-liees.png)

- **Note de réunion** ouvre Cairn sur `/notes/reunion?titre=…&date=…&fin=…&lien=…`, prérempli avec le titre, le début et la fin (ISO 8601 avec le fuseau d'Alfred) et l'adresse de l'événement. Cairn crée la note quand on appuie sur « Créer la note ».
- **Les notes de Cairn** qui renvoient vers l'événement s'affichent dessous, avec leur date de mise à jour. Le serveur d'Alfred les demande à Cairn (`GET /api/links?url=`, en-tête `Authorization: Bearer <SUITE_TOKEN>`) : titres et adresses seulement, jamais le contenu, et le jeton ne quitte jamais le serveur. La liste se recharge quand on revient sur l'onglet d'Alfred.
- **Lier une note Cairn** reste possible à la main, comme avant.

## L'adresse d'un événement

Chaque événement a une adresse stable, écrite dans la note comme lien retour :

```
https://alfred.postmelo.ch/evenements/<UID iCalendar encodé>
https://alfred.postmelo.ch/evenements/<UID>/20261123T080000Z   (une occurrence d'une série)
https://alfred.postmelo.ch/evenements/<UID>/2026-11-23         (une occurrence d'une série en journée entière)
```

Elle suit l'UID iCalendar, qui ne change ni avec iCloud ni en changeant de calendrier. Dans une série, chaque occurrence a sa propre adresse (repérée par son début d'origine), donc ses propres notes : la note du point hebdo du 23 n'apparaît pas sur celui du 30. Ouvrir l'adresse ouvre l'événement dans Alfred, à sa date ; sans session, la connexion (mot de passe ou Compte Postmelo) ramène sur l'événement.

## Réglages (.env d'Alfred)

| Variable | Rôle |
| --- | --- |
| `CAIRN_URL` | Adresse de Cairn. Défaut : `https://cairn.postmelo.ch`. Pas d'ancienne adresse qui redirige : le jeton ne suit pas une redirection. |
| `SUITE_TOKEN` | Le même secret que `SUITE_TOKEN` dans le `.env` de Cairn (à la racine de son dépôt, ~/cairn/.env sur le VPS), 32 caractères au moins (`openssl rand -hex 32`). Vide : le bouton marche, la rubrique ne montre que les liens collés à la main. |
| `ALFRED_PUBLIC_URL` | Adresse publique d'Alfred, base des adresses d'événement. Défaut : `https://alfred.postmelo.ch`. Elle doit figurer dans `SUITE_APPS` de Cairn (c'est le cas par défaut), sinon Cairn ignore le lien retour. |
